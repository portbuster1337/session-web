// Message requests, exactly like session-desktop (models/conversation.ts hasValidIncomingRequestValues /
// hasValidOutgoingRequestValues, interactions/conversationInteractions.ts, receiver/*): a real
// SessionClient fed with real encrypted Session messages; only the network is replaced.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sodiumReady, sodium } from '../../src/core/sodium';
import { randomBytes, toBase64, toHex, utf8 } from '../../src/core/bytes';
import { identityFromSeed, type Identity } from '../../src/core/keys';
import { decode1o1, encodeFor1o1 } from '../../src/core/protocol';
import { SessionProtos } from '../../src/core/proto';
import { makeSubaccount } from '../../src/core/groups';
import { MemoryBackend, Vault } from '../../src/core/vault';
import type { RetrievedMessage } from '../../src/core/net/swarmApi';
import type { Transport } from '../../src/core/net/types';
import { SessionClient } from '../../src/client/client';
import * as M from '../../src/client/messages';

await sodiumReady();

const offline: Transport = {
  seed: async () => {
    throw new Error('offline');
  },
  onion: async () => {
    throw new Error('offline');
  },
  probe: async () => {
    throw new Error('offline');
  },
};

type Sent = { dest: string; data: Uint8Array };

// one clock for the client and for the messages "the others" send, so ordering is deterministic
let clock = Date.now() - 600_000;
const ts = () => (clock += 1000);
type SwarmReq = { method: string; params: Record<string, unknown> };

async function setup() {
  const vault = await Vault.create(new MemoryBackend(), 'pw', { ops: 1, mem: 8 * 1024 * 1024 });
  const notes: Array<{ title: string; body: string; private?: boolean }> = [];
  const me = await SessionClient.createAccount(vault, offline, randomBytes(32), { displayName: 'Me', restoring: false }, {
    notify: n => notes.push(n),
    isVisible: () => false,
  });
  const sent: Array<Sent> = [];
  const swarm: Array<SwarmReq> = [];
  const downloads: Array<string> = [];
  const polled: Array<string> = [];
  me.net.syncTime = async () => undefined;
  me.net.now = () => (clock += 500);
  me.storeTo = async (dest, data) => {
    sent.push({ dest, data });
    return `out${sent.length}`;
  };
  me.net.swarmBatch = (async (_pk: string, build: (n: never) => Array<SwarmReq>) => {
    const reqs = build({} as never);
    swarm.push(...reqs);
    return { node: {}, results: reqs.map(() => ({ code: 200, body: {} })) };
  }) as unknown as typeof me.net.swarmBatch;
  me.downloadAttachment = async (_m, a) => {
    downloads.push(a);
  };
  me.groups.pollGroup = async id => {
    polled.push(id);
  };
  me.updateSettings({ notifications: true });
  return { me, sent, swarm, downloads, polled, notes };
}

let hashes = 0;

async function deliver(to: SessionClient, from: Identity, content: Uint8Array, sentAt: number): Promise<string> {
  const hash = `in${++hashes}`;
  const msg: RetrievedMessage = { hash, data: toBase64(encodeFor1o1(content, from, sentAt, to.sessionId)), timestamp: sentAt, expiration: sentAt + 14 * 86400_000 };
  await (to as unknown as { handleSwarmMessage(m: RetrievedMessage): Promise<void> }).handleSwarmMessage(msg);
  return hash;
}

const person = (name: string) => ({ id: identityFromSeed(randomBytes(32)), name });
const noExpiry = { mode: 'off' as const, seconds: 0 };
const photo = (): M.OutgoingPointer => ({ deprecatedId: 0, contentType: 'image/jpeg', key: randomBytes(32), size: 1234, url: 'http://filev2.getsession.org/file/abc#d' });

function visible(from: { name: string }, sentAt: number, body: string, withPhoto = false) {
  return M.visibleMessage({ sentAt, body, attachments: withPhoto ? [photo()] : [], profile: { displayName: from.name, updatedAtSeconds: 1 }, expiration: noExpiry });
}

function contentsTo(sent: Array<Sent>, who: Identity) {
  return sent.filter(s => s.dest === who.sessionId).map(s => decode1o1(s.data, who).content);
}

async function waitFor(what: string, fn: () => unknown) {
  for (let i = 0; i < 200; i++) {
    if (fn()) return;
    await new Promise(r => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

function inviteContent(inviter: { name: string }, me: SessionClient, sentAt: number) {
  const kp = sodium().crypto_sign_seed_keypair(randomBytes(32));
  const groupId = `03${toHex(kp.publicKey)}`;
  const content = SessionProtos.Content.encode({
    sigTimestamp: sentAt,
    dataMessage: {
      profile: { displayName: inviter.name, lastUpdateSeconds: 1 },
      groupUpdateMessage: {
        inviteMessage: {
          groupSessionId: groupId,
          name: 'Weekend plans',
          memberAuthData: makeSubaccount(kp.privateKey, me.sessionId),
          adminSignature: sodium().crypto_sign_detached(utf8(`INVITE${me.sessionId}${sentAt}`), kp.privateKey),
        },
      },
    },
  }).finish();
  return { groupId, content };
}

test('a message from someone new is a message request until accepted; accepting sends a MessageRequestResponse', async () => {
  const { me, sent, downloads, notes } = await setup();
  const bob = person('Bob');
  await deliver(me, bob.id, visible(bob, ts(), 'Hi, I am Bob', true), clock);

  assert.deepEqual(me.requestList().map(c => c.id), [bob.id.sessionId]);
  assert.ok(!me.conversationList().some(c => c.id === bob.id.sessionId), 'requests are not in the conversation list');
  assert.equal(me.isIncomingRequest(bob.id.sessionId), true);
  assert.equal(me.unreadRequestCount(), 1, 'the Message Requests banner counts it');
  assert.equal(me.displayName(bob.id.sessionId), 'Bob');
  assert.equal(me.canReact(bob.id.sessionId), false, 'no reactions in message requests');
  assert.equal(me.canChangeExpiration(bob.id.sessionId), false, 'no disappearing settings in message requests');
  assert.deepEqual(downloads, [], 'media of a request is not downloaded');
  // (with "No Name or Content", the default, a notification must not say which account it is for)
  assert.deepEqual(notes, [{ title: 'Session', body: 'You have a new message request', convoId: bob.id.sessionId, account: { id: me.sessionId, name: 'Me' }, private: true }]);

  await deliver(me, bob.id, visible(bob, ts(), 'are you there?'), clock);
  assert.equal(notes.length, 1, 'only the first message of a request is announced');

  await me.acceptRequest(bob.id.sessionId);
  assert.equal(me.isFriend(bob.id.sessionId), true);
  assert.deepEqual(me.requestList(), []);
  assert.ok(me.conversationList().some(c => c.id === bob.id.sessionId));
  const toBob = contentsTo(sent, bob.id);
  assert.equal(toBob.length, 1);
  assert.equal(toBob[0].messageRequestResponse?.isApproved, true);
  assert.equal(toBob[0].messageRequestResponse?.profile?.displayName, 'Me', 'our profile travels with the response');
  const accepted = me.getMessages(bob.id.sessionId).find(m => m.kind === 'request-accepted');
  assert.ok(accepted?.outgoing, '"You have accepted the message request from Bob."');

  // like the official apps, files of a 1:1 chat only download after "Click to download" / Auto Download
  assert.deepEqual(downloads, []);
  me.setAutoDownload(bob.id.sessionId, true);
  assert.equal(downloads.length, 1, 'pending media is fetched once trusted');
  await deliver(me, bob.id, visible(bob, ts(), 'one more', true), clock);
  assert.equal(downloads.length, 2, 'and new media downloads automatically');
  await me.stop();
});

test('replying to a message request accepts it, with the MessageRequestResponse sent first', async () => {
  const { me, sent } = await setup();
  const bob = person('Bob');
  await deliver(me, bob.id, visible(bob, ts(), 'hello?'), clock);
  const reply = await me.sendMessage(bob.id.sessionId, { body: 'hello back' });
  await waitFor('reply sent', () => reply.status === 'sent');
  const toBob = contentsTo(sent, bob.id);
  assert.equal(toBob[0].messageRequestResponse?.isApproved, true);
  assert.equal(toBob[1].dataMessage?.body, 'hello back');
  assert.equal(me.isFriend(bob.id.sessionId), true);
  assert.deepEqual(
    me.getMessages(bob.id.sessionId).map(m => (m.kind === 'visible' ? m.body : m.kind)),
    ['hello?', 'request-accepted', 'hello back']
  );
  // the copy synced to our other devices is a normal message (no second response)
  assert.equal(contentsTo(sent, me.id).filter(c => c.messageRequestResponse).length, 0);
  await me.stop();
});

test('deleting a request hides it and removes it from our swarm; blocking drops everything from them', async () => {
  const { me, swarm } = await setup();
  const bob = person('Bob');
  const h1 = await deliver(me, bob.id, visible(bob, ts(), 'first'), clock);
  const h2 = await deliver(me, bob.id, visible(bob, ts(), 'second'), clock);
  await me.declineRequest(bob.id.sessionId);
  assert.deepEqual(me.requestList(), []);
  assert.deepEqual(me.getMessages(bob.id.sessionId), []);
  const deleted = swarm.filter(r => r.method === 'delete').flatMap(r => r.params.messages as Array<string>);
  assert.deepEqual(deleted.sort(), [h1, h2].sort(), 'the request is also deleted from our swarm');
  assert.equal(contentsTo([], bob.id).length, 0, 'nothing is sent to them');

  // a new message brings the request back
  await deliver(me, bob.id, visible(bob, ts(), 'please reply'), clock);
  assert.deepEqual(me.requestList().map(c => c.id), [bob.id.sessionId]);

  await me.declineRequest(bob.id.sessionId, true);
  assert.deepEqual(me.blockedList().map(c => c.id), [bob.id.sessionId]);
  await deliver(me, bob.id, visible(bob, ts(), 'let me in'), clock);
  assert.deepEqual(me.getMessages(bob.id.sessionId), [], 'messages from blocked accounts are dropped');
  assert.deepEqual(me.requestList(), []);
  await me.stop();
});

test('an outgoing request: text only until they accept; their response or their reply accepts it', async () => {
  const { me, sent } = await setup();
  const carol = person('Carol');
  me.startConversation(carol.id.sessionId);
  assert.equal(me.isOutgoingRequest(carol.id.sessionId), true);
  assert.ok(!me.conversationList().some(c => c.id === carol.id.sessionId), 'only listed once we wrote');
  assert.equal(me.canSendAttachments(carol.id.sessionId), false);
  const file = { data: utf8('x'), contentType: 'image/png' };
  await assert.rejects(me.sendMessage(carol.id.sessionId, { files: [file] }), /You cannot send attachments until your Message Request is accepted/);
  await assert.rejects(me.sendMessage(carol.id.sessionId, { files: [{ ...file, voice: true }] }), /You cannot send voice messages until your Message Request is accepted/);

  const hi = await me.sendMessage(carol.id.sessionId, { body: 'hi Carol' });
  await waitFor('hi sent', () => hi.status === 'sent');
  assert.ok(me.conversationList().some(c => c.id === carol.id.sessionId));
  assert.equal(me.isOutgoingRequest(carol.id.sessionId), true);
  assert.equal(me.canChangeExpiration(carol.id.sessionId), false);
  assert.equal(contentsTo(sent, carol.id).filter(c => c.messageRequestResponse).length, 0, 'we started it: no response is sent');

  await deliver(me, carol.id, M.messageRequestResponse(ts(), { displayName: 'Carol', updatedAtSeconds: 1 }), clock);
  assert.equal(me.isFriend(carol.id.sessionId), true);
  assert.equal(me.canSendAttachments(carol.id.sessionId), true);
  assert.equal(me.canChangeExpiration(carol.id.sessionId), true);
  const notice = me.getMessages(carol.id.sessionId).find(m => m.kind === 'request-accepted');
  assert.ok(notice && !notice.outgoing, '"Your message request has been accepted."');

  // an older client that only replies also accepts the request
  const dave = person('Dave');
  me.startConversation(dave.id.sessionId);
  await me.sendMessage(dave.id.sessionId, { body: 'hi Dave' });
  await deliver(me, dave.id, visible(dave, ts(), 'hey'), clock);
  assert.equal(me.isFriend(dave.id.sessionId), true);
  assert.deepEqual(
    me.getMessages(dave.id.sessionId).map(m => m.kind),
    ['visible', 'request-accepted', 'visible']
  );
  await me.stop();
});

test('group invites: from someone we accepted they join directly, otherwise they wait in Message Requests', async () => {
  const { me, swarm, polled } = await setup();
  const alice = person('Alice');
  me.startConversation(alice.id.sessionId);
  await me.sendMessage(alice.id.sessionId, { body: 'hi Alice' });
  const g1 = inviteContent(alice, me, ts());
  await deliver(me, alice.id, g1.content, clock);
  assert.equal(me.groups.get(g1.groupId)?.invitePending, false);
  assert.ok(me.conversationList().some(c => c.id === g1.groupId));
  assert.deepEqual(polled, [g1.groupId]);

  const eve = person('Eve');
  const g2 = inviteContent(eve, me, ts());
  const inviteHash = await deliver(me, eve.id, g2.content, clock);
  assert.deepEqual(me.requestList().map(c => c.id), [g2.groupId]);
  assert.ok(!me.conversationList().some(c => c.id === g2.groupId));
  assert.equal(me.unreadRequestCount(), 1, 'a group invite shows in the banner');
  assert.ok(!polled.includes(g2.groupId), 'the group is not polled before accepting');

  // Block on a group invite blocks the person who sent it, and deletes the invite
  await me.declineRequest(g2.groupId, true);
  assert.equal(me.groups.get(g2.groupId), undefined);
  assert.deepEqual(me.blockedList().map(c => c.id), [eve.id.sessionId]);
  assert.ok(swarm.some(r => r.method === 'delete' && (r.params.messages as Array<string>).includes(inviteHash)));
  const g3 = inviteContent(eve, me, ts());
  await deliver(me, eve.id, g3.content, clock);
  assert.equal(me.groups.get(g3.groupId), undefined, 'invites from blocked accounts are dropped');

  // "Sending a message to this group will automatically accept the group invite."
  const frank = person('Frank');
  const g4 = inviteContent(frank, me, ts());
  await deliver(me, frank.id, g4.content, clock);
  assert.equal(me.groups.get(g4.groupId)?.invitePending, true);
  await me.sendMessage(g4.groupId, { body: 'count me in' });
  assert.equal(me.groups.get(g4.groupId)?.invitePending, false);
  assert.ok(me.conversationList().some(c => c.id === g4.groupId));
  await me.stop();
});

test('Clear All, Delete Contact and the hidden Message Requests banner', async () => {
  const { me } = await setup();
  const [bob, carol, dave, alice] = [person('Bob'), person('Carol'), person('Dave'), person('Alice')];
  await deliver(me, bob.id, visible(bob, ts(), 'hi'), clock);
  await deliver(me, carol.id, visible(carol, ts(), 'hi'), clock);
  me.updateSettings({ hideMessageRequests: true });
  await deliver(me, carol.id, visible(carol, ts(), 'hi again'), clock);
  assert.equal(me.settings.hideMessageRequests, true, 'more messages in an existing request keep the banner hidden');
  await deliver(me, dave.id, visible(dave, ts(), 'hello'), clock);
  assert.equal(me.settings.hideMessageRequests, false, 'a new request brings the banner back');
  await me.clearAllRequests();
  assert.deepEqual(me.requestList(), []);

  me.startConversation(alice.id.sessionId);
  await me.sendMessage(alice.id.sessionId, { body: 'hi' });
  await deliver(me, alice.id, visible(alice, ts(), 'hey'), clock);
  assert.equal(me.isFriend(alice.id.sessionId), true);
  me.deleteContact(alice.id.sessionId);
  assert.ok(!me.conversationList().some(c => c.id === alice.id.sessionId));
  await deliver(me, alice.id, visible(alice, ts(), 'are we still friends?'), clock);
  assert.deepEqual(me.requestList().map(c => c.id), [alice.id.sessionId], 'future messages arrive as a message request');
  await me.stop();
});

test('notifications follow the "Notification Content" setting', async () => {
  const { me, notes } = await setup();
  // privacy first: "No Name or Content" is the default here (session-desktop defaults to "Name and Content")
  assert.equal(me.settings.notificationContent, 'none');
  me.updateSettings({ notificationContent: 'message' });
  const bob = person('Bob');
  me.startConversation(bob.id.sessionId);
  await me.sendMessage(bob.id.sessionId, { body: 'hi' });
  await deliver(me, bob.id, visible(bob, ts(), 'secret plans'), clock);
  me.updateSettings({ notificationContent: 'name' });
  await deliver(me, bob.id, visible(bob, ts(), 'more plans'), clock);
  me.updateSettings({ notificationContent: 'none' });
  await deliver(me, bob.id, visible(bob, ts(), 'even more'), clock);
  assert.deepEqual(
    notes.map(n => [n.title, n.body, !!n.private]),
    [
      ['Bob', 'secret plans', false],
      ['New Message', 'From: Bob', false],
      // and it must not say which account it is for either
      ['Session', 'New Message', true],
    ]
  );
  await me.stop();
});
