// Groups v2 + disappearing messages, end to end over the real Session network (3 clients).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, ChildProcess } from 'node:child_process';
import { sodiumReady } from '../../src/core/sodium';
import { randomBytes } from '../../src/core/bytes';
import { WispTransport } from '../../src/core/net/wispTransport';
import { MemoryBackend, Vault } from '../../src/core/vault';
import { SessionClient } from '../../src/client/client';

const PORT = 20000 + Math.floor(Math.random() * 1000);
let relay: ChildProcess;
const clients: Array<SessionClient> = [];

async function newClient(name: string) {
  const vault = await Vault.create(new MemoryBackend(), 'pw', { ops: 1, mem: 8 * 1024 * 1024 });
  const c = await SessionClient.createAccount(vault, new WispTransport([`ws://127.0.0.1:${PORT}/wisp/`]), randomBytes(32), { displayName: name, restoring: false }, {
    log: (l, m) => {
      if (l === 'warn' || l === 'error') console.log(`[${name}:${l}] ${m}`);
    },
  });
  clients.push(c);
  c.start();
  return c;
}

async function waitFor<T>(what: string, fn: () => T | undefined | null | false, timeoutMs = 120000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, 500));
  }
}

const JPEG = Uint8Array.from(Buffer.from('ffd8ffe000104a46494600010100000100010000ffdb004300080606070605080707070909080a0c140d0c0b0b0c1912130f141d1a1f1e1d1a1c1c20242e2720222c231c1c2837292c30313434341f27393d38323c2e333432ffc0000b080001000101011100ffc4001f0000010501010101010100000000000000000102030405060708090a0bffc400b5100002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffda0008010100003f00fbd3ffd9', 'hex'));

before(async () => {
  await sodiumReady();
  relay = spawn(process.execPath, ['server/relay.mjs', '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((resolve, reject) => {
    relay.stdout!.on('data', d => String(d).includes('listening') && resolve());
    relay.on('exit', c => reject(new Error(`relay exited ${c}`)));
  });
});

after(async () => {
  for (const c of clients) await c.stop();
  relay?.kill();
});

test('groups: create, invite, accept, chat with media, rename, roles, remove; disappearing messages', async () => {
  const alice = await newClient('Alice');
  const bob = await newClient('Bob');
  const carol = await newClient('Carol');
  for (const c of [alice, bob, carol]) await waitFor('online', () => c.netStatus === 'online');

  // Bob and Alice are contacts (Bob wrote to Alice, she accepted) -> his invite is accepted
  // automatically; Carol does not know Alice, so the invite waits in her Message Requests
  bob.startConversation(alice.sessionId);
  const hiAlice = await bob.sendMessage(alice.sessionId, { body: 'hi Alice' });
  await waitFor('hi sent', () => hiAlice.status === 'sent');
  await waitFor('request at alice', () => alice.requestList().some(c => c.id === bob.sessionId));
  await alice.acceptRequest(bob.sessionId);
  await waitFor('alice accepted at bob', () => bob.isFriend(alice.sessionId));

  const groupId = await alice.groups.createGroup('Web Test Group', [bob.sessionId, carol.sessionId]);
  assert.ok(groupId.startsWith('03'));
  assert.equal(alice.groups.isAdmin(groupId), true);

  await waitFor('bob joined', () => bob.groups.get(groupId) && !bob.groups.get(groupId)!.invitePending && bob.groups.get(groupId)!.keys.length > 0);
  assert.equal(bob.displayName(groupId), 'Web Test Group');
  const carolReq = await waitFor('carol invite request', () => carol.requestList().find(c => c.id === groupId));
  assert.ok(carolReq);
  await carol.acceptRequest(groupId);
  await waitFor('carol has keys', () => carol.groups.get(groupId)!.keys.length > 0);

  // roles: Alice is admin, others members; invite acceptance is tracked by the admin
  const members = await waitFor('members at carol', () => (carol.groups.membersOf(groupId).length === 3 ? carol.groups.membersOf(groupId) : null));
  assert.ok(members.find(m => m.sessionId === alice.sessionId)?.admin);
  assert.equal(members.find(m => m.sessionId === bob.sessionId)?.admin, false);
  await waitFor('invite accepted by bob recorded by admin', () => alice.groups.membersOf(groupId).find(m => m.sessionId === bob.sessionId)?.inviteStatus === 0);

  // group chat with text and a photo
  const hello = await bob.sendMessage(groupId, { body: 'hello group from Bob' });
  await waitFor('bob sent', () => hello.status === 'sent');
  await waitFor('alice got bob msg', () => alice.getMessages(groupId).find(m => m.body === 'hello group from Bob' && m.author === bob.sessionId));
  await waitFor('carol got bob msg', () => carol.getMessages(groupId).find(m => m.body === 'hello group from Bob'));
  const photo = await carol.sendMessage(groupId, { body: 'group photo', files: [{ data: JPEG, contentType: 'image/jpeg', fileName: 'p.jpg', width: 1, height: 1 }] });
  await waitFor('carol photo sent', () => photo.status === 'sent');
  const photoAtBob = await waitFor('photo at bob', () => bob.getMessages(groupId).find(m => m.body === 'group photo'));
  await waitFor('photo downloaded by bob', () => photoAtBob.attachments[0].state === 'ready');
  assert.deepEqual(await bob.getAttachmentBytes(photoAtBob.attachments[0].id), JPEG);
  assert.equal(bob.authorName(carol.sessionId), 'Carol');

  // reactions in a group
  const bobMsgAtCarol = carol.getMessages(groupId).find(m => m.body === 'hello group from Bob')!;
  await carol.react(bobMsgAtCarol.id, '❤️');
  await waitFor('reaction at bob', () => hello.reactions?.['❤️']?.includes(carol.sessionId));

  // admin renames the group; members see the new name and an update message
  await alice.groups.renameGroup(groupId, 'Renamed Group');
  await waitFor('rename at carol', () => carol.displayName(groupId) === 'Renamed Group');
  await waitFor('rename notice at bob', () => bob.getMessages(groupId).find(m => m.kind === 'group-update' && m.body?.includes('Renamed Group')));

  // only admins can change group settings
  await assert.rejects(bob.groups.renameGroup(groupId, 'nope'));

  // disappearing messages in the group (admin only, "disappear after send")
  assert.deepEqual(bob.expirationModes(groupId), ['off', 'deleteAfterSend']);
  assert.equal(bob.canChangeExpiration(groupId), false);
  await alice.setExpiration(groupId, 'deleteAfterSend', 86400);
  await waitFor('group timer at bob', () => bob.convos.get(groupId)?.expirationMode === 'deleteAfterSend' && bob.convos.get(groupId)?.expirationSeconds === 86400);
  const ephemeral = await bob.sendMessage(groupId, { body: 'this disappears in 1 day' });
  await waitFor('ephemeral sent', () => ephemeral.status === 'sent');
  assert.ok(ephemeral.expiresAt && Math.abs(ephemeral.expiresAt - (ephemeral.sentAt + 86400 * 1000)) < 1000);
  const ephAtCarol = await waitFor('ephemeral at carol', () => carol.getMessages(groupId).find(m => m.body === 'this disappears in 1 day'));
  assert.equal(ephAtCarol.expirationMode, 'deleteAfterSend');
  assert.ok(ephAtCarol.expiresAt && Math.abs(ephAtCarol.expiresAt - (ephAtCarol.sentAt + 86400 * 1000)) < 1000);

  // promote Bob to admin: he receives the group key and can then rename
  await alice.groups.promote(groupId, bob.sessionId);
  await waitFor('bob is admin', () => bob.groups.isAdmin(groupId));
  await waitFor('bob shown as admin to carol', () => carol.groups.membersOf(groupId).find(m => m.sessionId === bob.sessionId)?.admin);

  // remove Carol: she is notified and can no longer send
  await alice.groups.removeMembers(groupId, [carol.sessionId]);
  await waitFor('carol kicked', () => carol.groups.get(groupId)?.kicked);
  await assert.rejects(carol.sendMessage(groupId, { body: 'should fail' }));
  await waitFor('carol gone for bob', () => !bob.groups.membersOf(groupId).some(m => m.sessionId === carol.sessionId));
  // the group keeps working for the remaining members after the rekey
  const after = await alice.sendMessage(groupId, { body: 'after removal' });
  await waitFor('after removal sent', () => after.status === 'sent');
  await waitFor('after removal at bob', () => bob.getMessages(groupId).find(m => m.body === 'after removal'));

  // DM disappearing messages: after read (12h) and after send; and a short timer that really deletes
  alice.startConversation(bob.sessionId);
  assert.deepEqual(alice.expirationModes(bob.sessionId), ['off', 'deleteAfterRead', 'deleteAfterSend']);
  await alice.setExpiration(bob.sessionId, 'deleteAfterRead', 43200);
  await waitFor('dm timer at bob', () => bob.convos.get(alice.sessionId)?.expirationMode === 'deleteAfterRead');
  const dar = await alice.sendMessage(bob.sessionId, { body: 'read me, then I vanish' });
  await waitFor('dar sent', () => dar.status === 'sent');
  const darAtBob = await waitFor('dar at bob', () => bob.getMessages(alice.sessionId).find(m => m.body === 'read me, then I vanish'));
  assert.equal(darAtBob.expiresAt, undefined); // the timer starts when read
  bob.markRead(alice.sessionId);
  assert.ok(darAtBob.expiresAt && Math.abs(darAtBob.expiresAt - (Date.now() + 43200 * 1000)) < 60000);

  await alice.setExpiration(bob.sessionId, 'deleteAfterSend', 10);
  const quick = await alice.sendMessage(bob.sessionId, { body: 'gone in 10 seconds' });
  await waitFor('quick sent', () => quick.status === 'sent');
  const quickAtBob = await waitFor('quick at bob', () => bob.getMessages(alice.sessionId).find(m => m.body === 'gone in 10 seconds'), 30000);
  assert.equal(quickAtBob.expirationMode, 'deleteAfterSend');
  await waitFor('quick deleted at alice', () => !alice.getMessages(bob.sessionId).some(m => m.id === quick.id), 30000);
  await waitFor('quick deleted at bob', () => !bob.getMessages(alice.sessionId).some(m => m.body === 'gone in 10 seconds'), 30000);
  console.log('group + disappearing message checks passed');
});
