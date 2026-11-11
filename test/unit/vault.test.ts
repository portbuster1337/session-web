// The encrypted vault: several accounts in one browser, each opened by its own password, duress
// passwords, decoy spaces, and the upgrade from version 1 (one password-wrapped key in the header).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sodium, sodiumReady } from '../../src/core/sodium';
import { fromBase64, randomBytes, toBase64, utf8 } from '../../src/core/bytes';
import { KeyKind, MemoryBackend, PasswordInUseError, Vault, WrongPasswordError } from '../../src/core/vault';

await sodiumReady();

const FAST = { ops: 1, mem: 8 * 1024 * 1024 };

test('one vault holds several accounts, each opened by its own password', async () => {
  const backend = new MemoryBackend();
  const a = await Vault.create(backend, 'password A', FAST);
  await a.putJSON('account', { who: 'A' });
  const b = await Vault.addAccount(backend, 'password B');
  await b.putJSON('account', { who: 'B' });
  assert.notEqual(a.recordId('account'), b.recordId('account'), 'record ids are keyed per account');

  assert.deepEqual(await (await Vault.unlock(backend, 'password A')).getJSON('account'), { who: 'A' });
  assert.deepEqual(await (await Vault.unlock(backend, 'password B')).getJSON('account'), { who: 'B' });
  await assert.rejects(Vault.unlock(backend, 'password C'), WrongPasswordError);
  await assert.rejects(Vault.addAccount(backend, 'password A'), PasswordInUseError, 'a password can only open one thing');
  await assert.rejects(a.addPassword('password B', KeyKind.WipeChats), PasswordInUseError);

  assert.deepEqual(Object.keys(backend.header!).sort(), ['createdAt', 'kdf', 'mem', 'ops', 'salt', 'v'], 'the header only holds KDF parameters');
  assert.equal(backend.header!.v, 2);
});

test('the records that hold the keys of the passwords look like any other record', async () => {
  const backend = new MemoryBackend();
  const v = await Vault.create(backend, 'pw', FAST);
  await v.addPassword('duress', KeyKind.WipeChats);
  await v.putJSON('small', { x: 1 });
  const sizes = new Set([...backend.data.values()].map(r => r.length));
  assert.deepEqual([...sizes], [24 + 256 + 16], 'same size: nonce + one padded bucket + tag');
  for (const id of backend.data.keys()) assert.match(id, /^[A-Za-z0-9_-]{22}$/);
});

test('a duress password opens the same account; afterwards it is turned into a normal password', async () => {
  const backend = new MemoryBackend();
  const v = await Vault.create(backend, 'real password', FAST);
  await v.putJSON('account', { me: 1 });
  await v.addPassword('duress password', KeyKind.WipeChats);

  const real = await Vault.unlock(backend, 'real password');
  assert.equal(real.kind, KeyKind.Account);
  const duress = await Vault.unlock(backend, 'duress password');
  assert.equal(duress.kind, KeyKind.WipeChats);
  assert.deepEqual(await duress.getJSON('account'), { me: 1 });
  const before = backend.data.get(duress.slot!)!;
  await duress.convertToAccount();
  assert.equal(duress.kind, KeyKind.Account);
  assert.equal(backend.data.get(duress.slot!)!.length, before.length, 'rewritten in place, same size');
  assert.notDeepEqual(backend.data.get(duress.slot!), before);
  assert.equal((await Vault.unlock(backend, 'duress password')).kind, KeyKind.Account);
  assert.equal((await Vault.unlock(backend, 'real password')).kind, KeyKind.Account);
});

test('changing the password replaces only the one used; checkPassword knows which one that was', async () => {
  const backend = new MemoryBackend();
  const v = await Vault.create(backend, 'old password', FAST);
  await v.addPassword('duress password', KeyKind.WipeChats);
  assert.equal(await v.checkPassword('old password'), true);
  assert.equal(await v.checkPassword('duress password'), false);
  await v.changePassword('new password');
  await assert.rejects(Vault.unlock(backend, 'old password'), WrongPasswordError);
  assert.equal((await Vault.unlock(backend, 'new password')).kind, KeyKind.Account);
  assert.equal((await Vault.unlock(backend, 'duress password')).kind, KeyKind.WipeChats, 'other passwords are kept');
  assert.equal(await v.checkPassword('new password'), true);
  await assert.rejects(v.changePassword('duress password'), PasswordInUseError);
});

test('spaces opened by key (decoy accounts) are separate, and get passwords of their own', async () => {
  const backend = new MemoryBackend();
  const real = await Vault.create(backend, 'real', FAST);
  await real.putJSON('account', { real: true });
  const decoy = real.newSpace();
  await decoy.putJSON('account', { decoy: true });
  const key = decoy.exportKey();
  assert.deepEqual(await real.openSpace(key).getJSON('account'), { decoy: true });
  assert.deepEqual(await real.getJSON('account'), { real: true });

  const slot = await decoy.addPassword('decoy password', KeyKind.Account);
  const opened = await Vault.unlock(backend, 'decoy password');
  assert.equal(opened.kind, KeyKind.Account, 'nothing shows that it is a decoy');
  assert.deepEqual(await opened.getJSON('account'), { decoy: true });
  await real.removePassword(slot);
  await assert.rejects(Vault.unlock(backend, 'decoy password'), WrongPasswordError);
});

test('version 1 vaults (one key wrapped in the header) are upgraded on the first unlock', async () => {
  const backend = new MemoryBackend();
  const v = await Vault.create(backend, 'my password', FAST);
  await v.putJSON('account', { kept: true });
  const masterKey = v.exportKey();
  await v.removeOwnPassword();
  // what version 1 wrote: XChaCha20-Poly1305(KEK, AD "session-web vault v1", masterKey) in the header
  const s = sodium();
  const h = backend.header!;
  const kek = s.crypto_pwhash(32, utf8('my password'), fromBase64(h.salt), h.ops, h.mem, s.crypto_pwhash_ALG_ARGON2ID13);
  const nonce = randomBytes(24);
  const ct = s.crypto_aead_xchacha20poly1305_ietf_encrypt(masterKey, utf8('session-web vault v1'), null, nonce, kek);
  backend.header = { ...h, v: 1, wrapped: toBase64(new Uint8Array([...nonce, ...ct])) };

  await assert.rejects(Vault.unlock(backend, 'not my password'), WrongPasswordError);
  await assert.rejects(Vault.addAccount(backend, 'my password'), PasswordInUseError, 'the old password is in use too');
  const up = await Vault.unlock(backend, 'my password');
  assert.deepEqual(await up.getJSON('account'), { kept: true });
  assert.equal(backend.header!.v, 2);
  assert.equal(backend.header!.wrapped, undefined, 'the wrapped key left the header');
  assert.deepEqual(await (await Vault.unlock(backend, 'my password')).getJSON('account'), { kept: true });
});

test('an empty vault removes itself', async () => {
  const backend = new MemoryBackend();
  const v = await Vault.create(backend, 'pw', FAST);
  await v.putJSON('x', 1);
  assert.equal(await v.destroyIfEmpty(), false);
  await v.delete('x');
  await v.removeOwnPassword();
  v.lock();
  assert.equal(await v.destroyIfEmpty(), true);
  assert.equal(backend.header, null);
  assert.equal(await Vault.exists(backend), false);
});
