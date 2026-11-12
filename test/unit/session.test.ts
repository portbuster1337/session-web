// Several accounts open at once (the account sidebar): each opened by its own password, listing
// the ones it was open with (encrypted), never decoys or accounts kept separate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sodiumReady } from '../../src/core/sodium';
import { generateMnemonic } from '../../src/core/mnemonic';
import { MemoryBackend, PasswordInUseError, Vault, WrongPasswordError } from '../../src/core/vault';
import { addDecoy, addWipePassword, readAccountList } from '../../src/client/accounts';
import { AccountListedError, AccountOpenError, AccountSession } from '../../src/client/session';
import { offline } from './fakeSwarm';

await sodiumReady();

const FAST = { ops: 1, mem: 8 * 1024 * 1024 };
const newSession = (backend: MemoryBackend) => new AccountSession({ backend: () => backend, transport: () => offline, hooks: () => ({}), kdf: FAST, start: false });
const tiles = (s: AccountSession) => s.tiles().map(t => `${t.name}${t.client ? '' : ' (locked)'}`);

/** a profile picture, as if it had been uploaded (the bytes are stored like a downloaded one) */
async function givePicture(c: Awaited<ReturnType<AccountSession['open']>>, url: string, bytes: Uint8Array) {
  await c.vault.putBytes('avatar:me', bytes);
  c.account.avatar = { url, key: new Uint8Array(32), localId: 'avatar:me', contentType: 'image/webp', state: 'ready', uploadedAt: Date.now() };
  c.emit();
}

test('accounts open together list each other; a locked one opens with its own password, without leaving the app', async () => {
  const backend = new MemoryBackend();
  const s = newSession(backend);
  const alice = await s.addNew({ mnemonic: generateMnemonic(), password: 'alice password', name: 'Alice', restoring: false });
  assert.deepEqual(tiles(s), ['Alice']);
  await assert.rejects(s.addNew({ mnemonic: generateMnemonic(), password: 'alice password', name: 'X', restoring: false }), PasswordInUseError, 'every account has its own password');
  const bob = await s.addNew({ mnemonic: generateMnemonic(), password: 'bob password', name: 'Bob', restoring: false });
  assert.equal(s.activeId, bob.sessionId, 'a new account is shown');
  assert.deepEqual(tiles(s), ['Alice', 'Bob'], 'oldest first');
  s.switchTo(alice.sessionId);
  assert.equal(s.active, alice, 'switching between open accounts needs no password');

  await givePicture(bob, 'https://files.example/bob', new Uint8Array([1, 2, 3]));
  alice.setDisplayName('Alice B.');
  await s.sync();
  assert.deepEqual(
    (await readAccountList(alice)).accounts.map(a => a.name),
    ['Bob']
  );
  assert.deepEqual(
    (await readAccountList(bob)).accounts.map(a => a.name),
    ['Alice B.'],
    'names follow'
  );
  await s.lockAll();
  assert.equal(s.clients.size, 0);

  // after locking: one password opens one account, which lists the other (locked)
  const s2 = newSession(backend);
  const a2 = await s2.open('alice password');
  assert.equal(a2.sessionId, alice.sessionId);
  assert.deepEqual(tiles(s2), ['Alice B.', 'Bob (locked)']);
  const bobTile = s2.tiles().find(t => t.name === 'Bob')!;
  assert.equal(bobTile.avatar, 'https://files.example/bob');
  assert.deepEqual([...((await s2.listedPicture(bob.sessionId)) ?? [])], [1, 2, 3], 'a copy of its picture, while it is locked');
  await assert.rejects(s2.open('wrong password'), WrongPasswordError);
  const b2 = await s2.open('bob password');
  assert.equal(s2.activeId, b2.sessionId);
  assert.deepEqual(tiles(s2), ['Alice B.', 'Bob']);
  assert.equal(await s2.open('alice password'), a2, 'an account that is open already is just shown');
  assert.equal(s2.activeId, a2.sessionId);
  await assert.rejects(s2.addNew({ mnemonic: a2.recoveryPassword(), password: 'another password', restoring: true }), AccountOpenError);
  await s2.lockAll();
});

test('signing in again to a listed account is refused (it is opened with its password instead)', async () => {
  const backend = new MemoryBackend();
  const s = newSession(backend);
  const mnemonic = generateMnemonic();
  await s.addNew({ mnemonic, password: 'first password', name: 'One', restoring: false });
  await s.addNew({ mnemonic: generateMnemonic(), password: 'second password', name: 'Two', restoring: false });
  await s.lockAll();
  const s2 = newSession(backend);
  await s2.open('second password');
  const before = await backend.count();
  await assert.rejects(s2.addNew({ mnemonic, password: 'third password', restoring: true }), AccountListedError);
  assert.equal(await backend.count(), before, 'nothing was written');
  await assert.rejects(Vault.unlock(backend, 'third password'), WrongPasswordError);
  await s2.lockAll();
});

test('a decoy is never listed with its real account, nor lists it', async () => {
  const backend = new MemoryBackend();
  const s = newSession(backend);
  const real = await s.addNew({ mnemonic: generateMnemonic(), password: 'real password', name: 'Real', restoring: false });
  const other = await s.addNew({ mnemonic: generateMnemonic(), password: 'other password', name: 'Other', restoring: false });
  await addDecoy(real, 'decoy password', 'Decoy');
  // the decoy opened in the same session (someone typed its password)
  const decoy = await s.open('decoy password');
  assert.equal(decoy.account.displayName, 'Decoy');
  assert.equal(s.isListed(decoy.sessionId), false);
  assert.equal(s.isListed(real.sessionId), true);
  assert.deepEqual((await readAccountList(decoy)).accounts, [], 'the decoy lists nothing');
  for (const c of [real, other]) assert.ok(!(await readAccountList(c)).accounts.some(a => a.id === decoy.sessionId), 'and is listed nowhere');
  await s.lockAll();

  // opened alone (under duress): just the decoy
  const s2 = newSession(backend);
  await s2.open('decoy password');
  assert.deepEqual(tiles(s2), ['Decoy']);
  await s2.lockAll();
});

test('an account kept separate is taken off the lists, and lists nothing', async () => {
  const backend = new MemoryBackend();
  const s = newSession(backend);
  const a = await s.addNew({ mnemonic: generateMnemonic(), password: 'password a', name: 'A', restoring: false });
  const h = await s.addNew({ mnemonic: generateMnemonic(), password: 'password h', name: 'Hidden', restoring: false });
  assert.deepEqual((await readAccountList(a)).accounts.map(x => x.name), ['Hidden']);
  h.updateSettings({ listWithOtherAccounts: false });
  await s.sync();
  assert.deepEqual((await readAccountList(a)).accounts, []);
  assert.deepEqual((await readAccountList(h)).accounts, []);
  await s.lockAll();
  const s2 = newSession(backend);
  await s2.open('password a');
  assert.deepEqual(tiles(s2), ['A'], 'nothing shows that it exists');
  await s2.lockAll();
});

test('removing: from the list (it stays in this browser), and from this browser', async () => {
  const backend = new MemoryBackend();
  const s = newSession(backend);
  const a = await s.addNew({ mnemonic: generateMnemonic(), password: 'password a', name: 'A', restoring: false });
  const b = await s.addNew({ mnemonic: generateMnemonic(), password: 'password b', name: 'B', restoring: false });
  const c = await s.addNew({ mnemonic: generateMnemonic(), password: 'password c', name: 'C', restoring: false });
  await givePicture(b, 'https://files.example/b', new Uint8Array([9]));
  await s.sync();
  await s.lockAll();

  const s2 = newSession(backend);
  await s2.open('password a');
  assert.deepEqual(tiles(s2), ['A', 'B (locked)', 'C (locked)']);
  await s2.removeFromList(b.sessionId);
  assert.deepEqual(tiles(s2), ['A', 'C (locked)']);
  assert.equal(await s2.listedPicture(b.sessionId), undefined, 'its picture is gone too');
  await s2.open('password b');
  assert.deepEqual(tiles(s2), ['A', 'B', 'C (locked)'], 'open together again: listed again');
  const shownBefore = s2.activeId;
  assert.equal(shownBefore, b.sessionId);
  await s2.removeFromBrowser(s2.active!);
  assert.equal(s2.activeId, a.sessionId, 'another open account is shown');
  assert.deepEqual(tiles(s2), ['A', 'C (locked)']);
  await assert.rejects(Vault.unlock(backend, 'password b'), WrongPasswordError);
  await s2.lockAll();
  assert.equal(c.vault.isLocked, true);
});

test('a duress "delete chats" password opened in the sidebar deletes the chats and the account list first', async () => {
  const backend = new MemoryBackend();
  const s = newSession(backend);
  const a = await s.addNew({ mnemonic: generateMnemonic(), password: 'password a', name: 'A', restoring: false });
  await s.addNew({ mnemonic: generateMnemonic(), password: 'password b', name: 'B', restoring: false });
  await addWipePassword(a, 'wipe a');
  await a.sendMessage(a.sessionId, { body: 'a note' }).catch(() => undefined);
  await s.lockAll();

  const s2 = newSession(backend);
  await s2.open('password b');
  const opened = await s2.open('wipe a');
  assert.equal(opened.sessionId, a.sessionId);
  assert.equal(opened.getMessages(a.sessionId).length, 0, 'no chats');
  assert.equal(s2.activeId, a.sessionId);
  await s2.lockAll();
  // the wipe password is a normal one now
  const v = await Vault.unlock(backend, 'wipe a');
  assert.equal(v.kind, 1);
  v.lock();
});

test('the lists are encrypted: no names or Account IDs on disk', async () => {
  const backend = new MemoryBackend();
  const s = newSession(backend);
  const a = await s.addNew({ mnemonic: generateMnemonic(), password: 'password a', name: 'Listed Name One', restoring: false });
  const b = await s.addNew({ mnemonic: generateMnemonic(), password: 'password b', name: 'Listed Name Two', restoring: false });
  await s.lockAll();
  const raw = (await backend.dumpRaw())
    .map(r => `${r.key} ${typeof r.value === 'string' ? r.value : Buffer.from(r.value).toString('latin1')}`)
    .join('\n');
  for (const secret of ['Listed Name', a.sessionId, b.sessionId, a.sessionId.slice(2, 20)]) assert.ok(!raw.includes(secret), secret);
});
