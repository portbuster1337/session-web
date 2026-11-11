// Multi-device sync through the user configs, end to end inside the client: two SessionClients with
// the same recovery password ("two devices") share an in-memory swarm that behaves like the storage
// server (retrieve after last_hash, store, delete, expire, batch and sequence).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, utf8 } from '../../src/core/bytes';
import { MemoryBackend } from '../../src/core/vault';
import { SessionClient } from '../../src/client/client';
import { FakeSwarm, attach, deliver, device, offline, person, sync, visible } from './fakeSwarm';

test('a second device signing in gets the profile, contacts and their state from the synced configs', async () => {
  const swarm = new FakeSwarm();
  const seed = randomBytes(32);
  const { client: a } = await device(swarm, seed, { name: 'Alice Web', restoring: false });
  const bob = person('Bob');
  const carol = person('Carol');
  await sync(a);
  assert.equal(swarm.messages(a.sessionId, 2).length, 1, 'the new account pushed its profile');

  a.startConversation(bob.id.sessionId);
  await a.sendMessage(bob.id.sessionId, { body: 'hi Bob' });
  const now = Date.now();
  deliver(swarm, a.sessionId, bob.id, visible(bob, now, 'hi Alice'), now);
  deliver(swarm, a.sessionId, carol.id, visible(carol, now - 5000, 'hello from Carol'), now - 5000);
  await sync(a);
  a.setNickname(bob.id.sessionId, 'Bobby');
  a.setPinned(bob.id.sessionId, true);
  await a.setExpiration(bob.id.sessionId, 'deleteAfterSend', 86400);
  await sync(a);
  const contactMsgs = swarm.messages(a.sessionId, 3);
  assert.equal(contactMsgs.length, 1, 'older contact configs were deleted from the swarm when replaced');

  // sign in on another device
  const { client: b } = await device(swarm, seed, { restoring: true });
  await sync(b);
  assert.equal(b.account.displayName, 'Alice Web', 'the display name comes from the synced profile');
  const bobAtB = b.convos.get(bob.id.sessionId)!;
  assert.equal(bobAtB.nickname, 'Bobby');
  assert.equal(bobAtB.priority, 1, 'pinned');
  assert.equal(bobAtB.approved, true);
  assert.equal(bobAtB.expirationMode, 'deleteAfterSend');
  assert.equal(bobAtB.expirationSeconds, 86400);
  assert.ok(b.conversationList().some(c => c.id === bob.id.sessionId));
  // Carol's message request is a request on the new device too
  assert.deepEqual(b.requestList().map(c => c.id), [carol.id.sessionId]);
  assert.equal(b.displayName(carol.id.sessionId), 'Carol');
  await a.stop();
  await b.stop();
});

test('changes on one device reach the other: blocks, nicknames, deleted contacts, Note to Self, read state', async () => {
  const swarm = new FakeSwarm();
  const seed = randomBytes(32);
  const { client: a } = await device(swarm, seed, { name: 'Me', restoring: false });
  const bob = person('Bob');
  const dave = person('Dave');
  await sync(a);
  for (const p of [bob, dave]) {
    a.startConversation(p.id.sessionId);
    await a.sendMessage(p.id.sessionId, { body: `hi ${p.name}` });
  }
  const t = Date.now() + 1000;
  deliver(swarm, a.sessionId, bob.id, visible(bob, t, 'unread 1'), t);
  deliver(swarm, a.sessionId, bob.id, visible(bob, t + 1, 'unread 2'), t + 1);
  await sync(a);
  const { client: b } = await device(swarm, seed, { restoring: true });
  await sync(b);
  assert.equal(b.convos.get(bob.id.sessionId)?.unread, 2);

  // on b: block Bob, set a nickname for Dave, hide Note to Self, read Bob's messages
  b.setBlocked(bob.id.sessionId, true);
  b.setNickname(dave.id.sessionId, 'D');
  b.setHidden(b.sessionId, true);
  b.markRead(bob.id.sessionId);
  await sync(b, a);
  assert.equal(a.convos.get(bob.id.sessionId)?.blocked, true);
  assert.equal(a.convos.get(dave.id.sessionId)?.nickname, 'D');
  assert.equal(a.convos.get(a.sessionId)?.hidden, true, 'Note to Self hidden on the other device');
  assert.equal(a.convos.get(bob.id.sessionId)?.unread, 0, 'read on the other device');

  // on a: "Delete Contact" Dave, "Delete Conversation" with Bob
  a.deleteContact(dave.id.sessionId);
  a.deleteConversation(bob.id.sessionId);
  await sync(a, b);
  assert.ok(!b.conversationList().some(c => c.id === dave.id.sessionId), 'deleted contact gone on b');
  assert.equal(b.convos.get(dave.id.sessionId)?.active, false);
  assert.deepEqual(b.getMessages(dave.id.sessionId), []);
  assert.equal(b.convos.get(bob.id.sessionId)?.hidden, true);
  assert.deepEqual(b.getMessages(bob.id.sessionId), [], 'hidden elsewhere: messages removed here too');

  // a device that signs in later does not bring back the deleted conversations from old messages
  const { client: c } = await device(swarm, seed, { restoring: true });
  await sync(c);
  assert.ok(!c.conversationList().some(x => x.id === dave.id.sessionId || x.id === bob.id.sessionId));
  assert.deepEqual(c.requestList(), []);
  for (const x of [a, b, c]) await x.stop();
});

test('concurrent changes on two devices are merged, and both end up the same', async () => {
  const swarm = new FakeSwarm();
  const seed = randomBytes(32);
  const { client: a } = await device(swarm, seed, { name: 'Me', restoring: false });
  const [p1, p2, p3] = [person('P1'), person('P2'), person('P3')];
  await sync(a);
  for (const p of [p1, p2, p3]) {
    a.startConversation(p.id.sessionId);
    await a.sendMessage(p.id.sessionId, { body: 'hi' });
  }
  await sync(a);
  const { client: b } = await device(swarm, seed, { restoring: true });
  await sync(b);
  // both change different things without seeing each other's change
  a.setNickname(p1.id.sessionId, 'one');
  a.setBlocked(p2.id.sessionId, true);
  b.setPinned(p3.id.sessionId, true);
  b.setNickname(p1.id.sessionId, 'uno');
  await a.pushConfigs();
  await b.pushConfigs();
  await sync(a, b, a, b);
  for (const x of [a, b]) {
    assert.equal(x.convos.get(p2.id.sessionId)?.blocked, true);
    assert.equal(x.convos.get(p3.id.sessionId)?.priority, 1);
    assert.ok(['one', 'uno'].includes(x.convos.get(p1.id.sessionId)?.nickname ?? ''));
  }
  assert.equal(a.convos.get(p1.id.sessionId)?.nickname, b.convos.get(p1.id.sessionId)?.nickname, 'both resolved the conflict the same way');
  // and nothing is pushed back and forth any more
  const before = swarm.requests.filter(r => r.method === 'store' && r.params.namespace === 3).length;
  await sync(a, b, a, b);
  assert.equal(swarm.requests.filter(r => r.method === 'store' && r.params.namespace === 3).length, before, 'no push loop');
  await a.stop();
  await b.stop();
});

test('configs survive a restart (state kept in the encrypted vault) and changes made offline are pushed later', async () => {
  const swarm = new FakeSwarm();
  const seed = randomBytes(32);
  const backend = new MemoryBackend();
  const { client: a, vault } = await device(swarm, seed, { name: 'Me', restoring: false, backend });
  const bob = person('Bob');
  await sync(a);
  a.startConversation(bob.id.sessionId);
  await a.sendMessage(bob.id.sessionId, { body: 'hi' });
  await sync(a);
  const stores = swarm.requests.filter(r => r.method === 'store' && (r.params.namespace as number) > 0).length;
  a.setNickname(bob.id.sessionId, 'B');
  a.flushConfigSync();
  await a.stop(); // before the push
  const a2 = attach(await SessionClient.load(vault, offline), swarm);
  await a2.pushConfigs();
  assert.equal(swarm.requests.filter(r => r.method === 'store' && (r.params.namespace as number) > 0).length, stores + 1, 'only the pending change is pushed');
  const { client: b } = await device(swarm, seed, { restoring: true });
  await sync(b);
  assert.equal(b.convos.get(bob.id.sessionId)?.nickname, 'B');
  await a2.stop();
  await b.stop();
});

test('upgrading from the read-only version: configs are fetched again and local data is kept', async () => {
  const swarm = new FakeSwarm();
  const seed = randomBytes(32);
  const backend = new MemoryBackend();
  const { client: a, vault } = await device(swarm, seed, { name: 'Me', restoring: false, backend });
  const bob = person('Bob');
  a.startConversation(bob.id.sessionId);
  await a.sendMessage(bob.id.sessionId, { body: 'hi' });
  await a.stop();
  // what the previous version stored: no config state, but poll positions in the config namespaces
  await vault.putJSON('configs', { applied: { 2: 3 }, raw: {}, contacts: {} });
  await vault.putJSON('poll', { lastHashes: { [`${'a'.repeat(64)}:2`]: 'old', [`${'a'.repeat(64)}:0`]: 'keep' }, seen: [] });
  const a2 = attach(await SessionClient.load(vault, offline), swarm);
  await sync(a2);
  const retrieves = swarm.requests.filter(r => r.method === 'retrieve' && r.params.namespace === 2);
  assert.equal(retrieves[retrieves.length - 1].params.last_hash, '', 'config namespaces are read from the start again');
  const { client: b } = await device(swarm, seed, { restoring: true });
  await sync(b);
  assert.equal(b.account.displayName, 'Me');
  assert.ok(b.conversationList().some(c => c.id === bob.id.sessionId), 'local contacts were added to the synced config');
  await a2.stop();
  await b.stop();
});

test('groups created, accepted or left on one device follow on the other', async () => {
  const swarm = new FakeSwarm();
  const seed = randomBytes(32);
  const { client: a } = await device(swarm, seed, { name: 'Me', restoring: false });
  await sync(a);
  const groupId = await a.groups.createGroup('Book club', []);
  await sync(a);
  const { client: b } = await device(swarm, seed, { restoring: true });
  await sync(b);
  const g = b.groups.get(groupId);
  assert.ok(g, 'the group is on the new device');
  assert.ok(g.adminSeed, 'with the admin key');
  assert.equal(b.displayName(groupId), 'Book club');
  assert.ok(b.conversationList().some(c => c.id === groupId));
  await b.groups.leaveGroup(groupId).catch(() => undefined);
  await sync(b, a);
  assert.equal(a.groups.get(groupId), undefined, 'left on the other device');
  assert.ok(!a.conversationList().some(c => c.id === groupId));
  assert.ok(utf8('x'));
  await a.stop();
  await b.stop();
});
