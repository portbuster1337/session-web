// Duress passwords and several accounts in one browser, end to end in the client on a simulated swarm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from '../../src/core/bytes';
import { KeyKind, MemoryBackend, Vault, WrongPasswordError } from '../../src/core/vault';
import { SessionClient } from '../../src/client/client';
import { addDecoy, addWipePassword, listDuress, openAccount, openDecoy, removeAccountFromBrowser, removeDuress } from '../../src/client/accounts';
import { FakeSwarm, attach, deliver, device, offline, person, sync, visible } from './fakeSwarm';

const settle = () => new Promise(r => setTimeout(r, 20));

test('duress "delete chats": every chat is deleted here and in the swarm, and the password becomes a normal one', async () => {
  const swarm = new FakeSwarm();
  const seed = randomBytes(32);
  const backend = new MemoryBackend();
  const { client: a } = await device(swarm, seed, { name: 'Me', restoring: false, backend });
  const bob = person('Bob');
  await sync(a);
  const t0 = Date.now() - 60_000;
  deliver(swarm, a.sessionId, bob.id, visible(bob, t0, 'secret from Bob'), t0);
  await sync(a);
  await a.acceptRequest(bob.id.sessionId);
  await a.sendMessage(bob.id.sessionId, { body: 'secret reply' });
  await a.sendMessage(a.sessionId, { body: 'secret note' });
  await settle();
  await sync(a);
  assert.equal(a.getMessages(bob.id.sessionId).filter(m => m.kind === 'visible').length, 2);
  assert.ok(swarm.messages(a.sessionId, 0).length >= 3, 'their message and our synced copies are in our swarm');

  await addWipePassword(a, 'duress password');
  const decoy = await addDecoy(a, 'decoy password', 'Decoy');
  assert.equal((await listDuress(a)).length, 2);
  await a.lock();

  // someone makes us unlock: the duress password
  const v = await Vault.unlock(backend, 'duress password');
  assert.equal(v.kind, KeyKind.WipeChats);
  const w = attach(await openAccount(v, offline), swarm);
  assert.equal(w.sessionId, a.sessionId, 'the account opens as usual');
  assert.equal(w.vault.kind, KeyKind.Account, 'and the password is a normal one now');
  assert.deepEqual(
    w.conversationList().map(c => c.id),
    [],
    'no chats are left (1:1 chats and Note to Self are deleted)'
  );
  assert.equal(w.getMessages(bob.id.sessionId).length, 0);
  assert.equal(w.getMessages(w.sessionId).length, 0);
  assert.deepEqual(await listDuress(w), [], 'no duress passwords are listed any more');
  await assert.rejects(Vault.unlock(backend, 'decoy password'), WrongPasswordError, 'the decoy account is gone');
  assert.equal(decoy.kind, 'decoy');

  // a message that arrives after the wipe but before the client is online again is not deleted
  const t1 = Date.now() + 1000;
  deliver(swarm, a.sessionId, bob.id, visible(bob, t1, 'after the wipe'), t1);

  // the first poll deletes what namespace 0 of our swarm held before the wipe (signed delete_before), not the configs
  await sync(w);
  const del = swarm.requests.filter(r => r.method === 'delete_before');
  assert.equal(del.length, 1);
  assert.equal(del[0].params.namespace, 0);
  assert.ok(Math.abs((del[0].params.before as number) - Date.now()) < 10_000, 'before: the moment of the wipe');
  assert.deepEqual(
    swarm.messages(a.sessionId, 0).map(m => m.timestamp),
    [t1],
    'only the new message is left'
  );
  assert.ok(swarm.messages(a.sessionId, 2).length > 0, 'the configs stay');
  await sync(w);
  assert.equal(swarm.requests.filter(r => r.method === 'delete_before').length, 1, 'only once');

  assert.deepEqual(
    w.getMessages(bob.id.sessionId).map(m => m.body),
    ['after the wipe']
  );

  // signing in again: nothing from before the wipe is left to restore
  const { client: other } = await device(swarm, seed, { restoring: true });
  await sync(other);
  assert.deepEqual(
    other.getMessages(bob.id.sessionId).map(m => m.body),
    ['after the wipe']
  );
  assert.equal(other.getMessages(other.sessionId).length, 0);
  assert.equal(other.convos.get(other.sessionId)?.hidden, true, 'Note to Self is hidden in the synced profile');

  // a message from before the wipe that a service node still had stays deleted; new ones arrive
  deliver(swarm, a.sessionId, bob.id, visible(bob, t0 + 1000, 'old secret'), t0 + 1000);
  await sync(w);
  assert.deepEqual(
    w.getMessages(bob.id.sessionId).map(m => m.body),
    ['after the wipe']
  );
  assert.ok(w.conversationList().some(c => c.id === bob.id.sessionId), 'a new message brings the chat back');

  // both passwords keep working; nothing more is deleted
  await w.lock();
  const again = attach(await openAccount(await Vault.unlock(backend, 'duress password'), offline), swarm);
  assert.deepEqual(
    again.getMessages(bob.id.sessionId).map(m => m.body),
    ['after the wipe']
  );
  await again.lock();
  assert.equal((await Vault.unlock(backend, 'pw')).kind, KeyKind.Account);
});

test('decoy account: made-up chats stored like real ones, opened by its own password, never sent', async () => {
  const swarm = new FakeSwarm();
  const backend = new MemoryBackend();
  const { client: a } = await device(swarm, randomBytes(32), { name: 'Real Me', restoring: false, backend });
  await sync(a);
  a.updateSettings({ theme: 'ocean-light', primaryColor: 'purple' });
  const entry = await addDecoy(a, 'decoy password', 'Sam Decoy');
  assert.equal(entry.name, 'Sam Decoy');
  assert.notEqual(entry.accountId, a.sessionId);

  // made up from the real account
  const d = await openDecoy(a, entry.id);
  const aunt = d.addLocalContact('Aunt Matilda');
  const t = Date.now() - 3 * 3600_000;
  d.addLocalMessage(aunt, { outgoing: false, body: 'Dinner at seven?', sentAt: t });
  d.addLocalMessage(aunt, { outgoing: true, body: 'See you then', sentAt: t + 120_000 });
  const extra = d.addLocalMessage(aunt, { outgoing: true, body: 'remove me', sentAt: t + 180_000 });
  d.removeMessage(extra.id);
  const gone = d.addLocalContact('Removed Person');
  d.forgetConversation(gone);
  await d.lock();
  await a.lock();

  // what someone sees who gets the decoy password
  const v = await Vault.unlock(backend, 'decoy password');
  assert.equal(v.kind, KeyKind.Account);
  const dc = attach(await openAccount(v, offline), swarm);
  assert.equal(dc.sessionId, entry.accountId);
  assert.equal(dc.account.displayName, 'Sam Decoy');
  assert.equal(dc.settings.theme, 'ocean-light', 'it looks like the real account');
  assert.equal(dc.settings.primaryColor, 'purple');
  assert.deepEqual(await listDuress(dc), []);
  const list = dc.conversationList().filter(c => c.id !== dc.sessionId);
  assert.deepEqual(
    list.map(c => dc.displayName(c.id)),
    ['Aunt Matilda']
  );
  const c = list[0];
  assert.ok(c.approved && c.approvedMe && c.active && !c.hidden && c.unread === 0);
  assert.equal(c.lastActivity, t + 120_000);
  const msgs = dc.getMessages(aunt);
  assert.deepEqual(
    msgs.map(m => [m.outgoing, m.body, m.author === (m.outgoing ? dc.sessionId : aunt), m.kind]),
    [
      [false, 'Dinner at seven?', true, 'visible'],
      [true, 'See you then', true, 'visible'],
    ]
  );
  for (const m of msgs) assert.match(m.hash ?? '', /^[A-Za-z0-9+/]{43}$/, 'with a storage hash like received or sent messages');
  assert.equal(msgs[1].status, 'sent');
  assert.equal(dc.convos.has(gone), false);

  // online it is a normal new account: its profile and contacts are synced, no message is sent
  await sync(dc);
  assert.equal(swarm.messages(dc.sessionId, 2).length, 1);
  assert.equal(swarm.messages(aunt).length, 0, 'nothing was sent to the made-up contact');
  await dc.lock();

  // the real account is untouched, and can remove the decoy completely
  const real = await openAccount(await Vault.unlock(backend, 'pw'), offline);
  assert.equal(real.account.displayName, 'Real Me');
  assert.equal(real.conversationList().some(x => x.id === aunt), false);
  const space = real.vault.openSpace(entry.key);
  const decoyIds = ['account', 'settings', 'convos', `msgs:${aunt}`, 'configs'].map(k => space.recordId(k));
  assert.ok(decoyIds.every(id => backend.data.has(id)));
  await removeDuress(real, entry.id);
  assert.ok(decoyIds.every(id => !backend.data.has(id)), 'the decoy records are deleted');
  await assert.rejects(Vault.unlock(backend, 'decoy password'), WrongPasswordError);
  assert.deepEqual(await listDuress(real), []);
});

test('several accounts in one browser: removing one keeps the others, removing the last removes the vault', async () => {
  const backend = new MemoryBackend();
  const va = await Vault.create(backend, 'password A', { ops: 1, mem: 8 * 1024 * 1024 });
  const a = await SessionClient.createAccount(va, offline, randomBytes(32), { displayName: 'A', restoring: false });
  await addWipePassword(a, 'duress A');
  const vb = await Vault.addAccount(backend, 'password B');
  const b = await SessionClient.createAccount(vb, offline, randomBytes(32), { displayName: 'B', restoring: false });
  await addDecoy(b, 'decoy B', 'B decoy');
  const bob = person('Bob');
  b.startConversation(bob.id.sessionId);
  await a.lock();
  await b.lock();

  const a2 = await openAccount(await Vault.unlock(backend, 'password A'), offline);
  assert.equal(a2.account.displayName, 'A');
  await removeAccountFromBrowser(a2);
  await assert.rejects(Vault.unlock(backend, 'password A'), WrongPasswordError);
  await assert.rejects(Vault.unlock(backend, 'duress A'), WrongPasswordError, 'its duress password went with it');
  assert.ok(backend.header, 'the other account is still here');

  const b2 = await openAccount(await Vault.unlock(backend, 'password B'), offline);
  assert.equal(b2.account.displayName, 'B');
  assert.ok(b2.convos.has(bob.id.sessionId));
  await removeAccountFromBrowser(b2);
  assert.equal(backend.header, null, 'nothing is left: the vault is removed');
  assert.equal(backend.data.size, 0);
});

test('a password whose account is gone does not open anything (and is forgotten)', async () => {
  const backend = new MemoryBackend();
  const v = await Vault.create(backend, 'pw', { ops: 1, mem: 8 * 1024 * 1024 });
  const c = await SessionClient.createAccount(v, offline, randomBytes(32), { displayName: 'X', restoring: false });
  await c.lock();
  const v2 = await Vault.unlock(backend, 'pw');
  await v2.deleteMany(['account']);
  await assert.rejects(openAccount(v2, offline), WrongPasswordError);
  await assert.rejects(Vault.unlock(backend, 'pw'), WrongPasswordError);
});
