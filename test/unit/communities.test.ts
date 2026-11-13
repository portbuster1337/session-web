// Communities against a simulated community server (test/unit/fakeSogs.ts): joining, what polls
// bring, posting, files, reactions, deletions, leaving, and the configs shared with other devices.
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { fromBase64, fromHex, randomBytes } from '../../src/core/bytes';
import { blind15Id, blind15Sign } from '../../src/core/blinding';
import { identityFromSeed, type Identity } from '../../src/core/keys';
import { SessionProtos } from '../../src/core/proto';
import { decodeCommunityMessage, encodeCommunityMessage } from '../../src/core/sogs';
import { userGroupsCommunities, volatileGetAllCommunities } from '../../src/core/userConfigs';
import { CommunityError } from '../../src/client/communities';
import { SessionClient } from '../../src/client/client';
import { MemoryBackend, Vault } from '../../src/core/vault';
import { FakeSwarm, attach, device, offline, sync } from './fakeSwarm';
import { FakeSogs } from './fakeSogs';

type Poster = { id: Identity; name: string };

const poster = (name: string): Poster => ({ id: identityFromSeed(randomBytes(32)), name });

function blindedOf(p: Poster, s: FakeSogs) {
  return blind15Id(p.id.edSk, fromHex(s.pubkey));
}

/** someone posts to a room, like a Session client does (padded Content, signed with their blinded key) */
function post(s: FakeSogs, token: string, p: Poster, body: string, opts: { at?: number; files?: Array<{ id: number; size: number; type: string }>; quote?: { id: number; author: string }; sigOffsetMs?: number; badSig?: boolean } = {}) {
  const at = opts.at ?? Date.now();
  const content = SessionProtos.Content.encode({
    sigTimestamp: at + (opts.sigOffsetMs ?? 0),
    dataMessage: {
      body,
      profile: { displayName: p.name, lastUpdateSeconds: Math.floor(at / 1000) },
      attachments: (opts.files ?? []).map(f => ({ id: f.id, contentType: f.type, size: f.size, url: `${s.base}/room/${token}/file/${f.id}` })),
      quote: opts.quote,
    },
  }).finish();
  const data = encodeCommunityMessage(content);
  const sig = blind15Sign(p.id.edSk, fromHex(s.pubkey), data);
  if (opts.badSig) sig[5] ^= 1;
  return s.addMessage(token, blindedOf(p, s), data, sig, (opts.files ?? []).map(f => f.id), at / 1000);
}

const running: Array<SessionClient> = [];
afterEach(() => {
  for (const c of running.splice(0)) c.communities.stop();
});

async function setup(name = 'Me') {
  const swarm = new FakeSwarm();
  const seed = randomBytes(32);
  const { client } = await device(swarm, seed, { name, restoring: false });
  await sync(client);
  const sogs = new FakeSogs('chat.example.org');
  sogs.attach(client);
  client.communities.autoPoll = false;
  client.communities.start();
  running.push(client);
  return { swarm, seed, client, sogs };
}

async function poll(c: SessionClient, s: FakeSogs) {
  while (await c.communities.pollServer(s.base)) {
    /* more */
  }
  await new Promise(r => setTimeout(r, 0));
}

const settle = () => new Promise(r => setTimeout(r, 20));

test('joining a community: its details, picture, recent messages (not unread), profiles and files', async () => {
  const { client, sogs } = await setup();
  const alice = poster('Alice');
  const bob = poster('Bob');
  const image = randomBytes(300);
  sogs.addRoom({ token: 'lobby', name: 'The Lobby', description: 'Say hi', imageId: sogs.addFile('lobby', image), activeUsers: 42 });
  const t = Date.now() - 60_000;
  post(sogs, 'lobby', alice, 'hello everyone', { at: t });
  const file = randomBytes(1000);
  const fileId = sogs.addFile('lobby', file);
  post(sogs, 'lobby', bob, 'a file', { at: t + 1000, files: [{ id: fileId, size: file.length, type: 'image/png' }] });
  // not signed by its sender: never shown
  post(sogs, 'lobby', alice, 'forged', { at: t + 2000, badSig: true });

  const id = await client.communities.join(sogs.url('lobby'));
  assert.equal(id, `${sogs.base}/lobby`);
  await settle();
  const c = client.convos.get(id)!;
  assert.equal(c.type, 'community');
  assert.equal(client.displayName(id), 'The Lobby');
  assert.ok(client.conversationList().some(x => x.id === id));
  assert.equal(c.unread, 0, 'what was said before joining is not unread');
  assert.equal(c.avatar?.state, 'ready');
  assert.deepEqual(await client.getAvatarBytes(id), image);
  const r = client.communities.get(id)!;
  assert.equal(r.description, 'Say hi');
  assert.equal(r.activeUsers, 42);

  const msgs = client.getMessages(id);
  assert.deepEqual(msgs.map(m => m.body), ['hello everyone', 'a file']);
  assert.equal(msgs[0].author, blindedOf(alice, sogs));
  assert.equal(msgs[0].sentAt, t, "the server's time");
  assert.equal(client.authorName(msgs[0].author), 'Alice');
  assert.equal(client.authorName(msgs[1].author), 'Bob');
  const att = msgs[1].attachments[0];
  assert.equal(att.state, 'ready', 'files in communities download by themselves');
  assert.deepEqual(await client.getAttachmentBytes(att.id), file);
  // our blinded ID signed every request
  const me = client.communities.ourId(r);
  assert.ok(sogs.requests.length && sogs.requests.every(q => q.who === me));
  assert.equal(client.meIn(id), me);
  assert.ok(client.isMe(me));
});

test('polls bring new messages (unread), deletions and reactions; edits are not shown', async () => {
  const { client, sogs } = await setup();
  const alice = poster('Alice');
  sogs.addRoom({ token: 'lobby' });
  const first = post(sogs, 'lobby', alice, 'one', { at: Date.now() - 5000 });
  const id = await client.communities.join(sogs.url('lobby'));
  const second = post(sogs, 'lobby', alice, 'two', { at: Date.now() + 1000 });
  post(sogs, 'lobby', alice, 'three', { at: Date.now() + 2000 });
  await poll(client, sogs);
  assert.deepEqual(client.getMessages(id).map(m => m.body), ['one', 'two', 'three']);
  assert.equal(client.convos.get(id)!.unread, 2);

  sogs.react('lobby', first.id, blindedOf(alice, sogs), '👍');
  sogs.react('lobby', first.id, 'ff'.repeat(33), '👍');
  sogs.deleteMessage('lobby', second.id);
  await poll(client, sogs);
  const msgs = client.getMessages(id);
  assert.deepEqual(msgs.map(m => m.body), ['one', 'three']);
  assert.equal(client.convos.get(id)!.unread, 1);
  assert.deepEqual(msgs[0].reactionCounts, { '👍': 2 });
  assert.ok(msgs[0].reactions!['👍'].includes(blindedOf(alice, sogs)));

  // an edit on the server (session-desktop takes a message once)
  const m = sogs.msgs.get('lobby')!.find(x => x.id === first.id)!;
  m.seqno = m.dataSeqno = 1000;
  await poll(client, sogs);
  assert.equal(client.getMessages(id)[0].body, 'one');

  client.markRead(id);
  assert.equal(client.convos.get(id)!.unread, 0);
});

test('a message whose own time is more than 6 hours from the server time is dropped', async () => {
  const { client, sogs } = await setup();
  const alice = poster('Alice');
  sogs.addRoom({ token: 'lobby' });
  post(sogs, 'lobby', alice, 'ok', { sigOffsetMs: 5 * 3600_000 });
  post(sogs, 'lobby', alice, 'too far', { sigOffsetMs: -7 * 3600_000 });
  const id = await client.communities.join(sogs.url('lobby'));
  assert.deepEqual(client.getMessages(id).map(m => m.body), ['ok']);
});

test('posting: signed by our blinded ID, with our profile, files uploaded to the room (not encrypted), quotes', async () => {
  const { client, sogs } = await setup('Me');
  const alice = poster('Alice');
  sogs.addRoom({ token: 'lobby' });
  const theirs = post(sogs, 'lobby', alice, 'question?', { at: Date.now() - 10_000 });
  const id = await client.communities.join(sogs.url('lobby'));
  const target = client.getMessages(id)[0];
  const photo = randomBytes(2048);
  const msg = await client.sendMessage(id, {
    body: 'answer',
    files: [{ data: photo, contentType: 'image/jpeg', fileName: 'p.jpg', width: 10, height: 20 }],
    quote: { id: target.sentAt, author: target.author },
  });
  await settle();
  assert.equal(msg.status, 'sent', msg.error);
  const me = client.communities.ourId(client.communities.get(id)!);
  assert.equal(msg.author, me);
  const stored = sogs.msgs.get('lobby')!.at(-1)!;
  assert.equal(stored.session_id, me);
  assert.equal(msg.serverId, stored.id);
  assert.equal(msg.sentAt, Math.floor(stored.posted * 1000), 'quotes refer to the server time');
  // the file: uploaded as it is, and linked to the post
  assert.equal(stored.files.length, 1);
  assert.deepEqual(sogs.files.get(stored.files[0])!.data, photo);
  const content = decodeCommunityMessage(fromBase64(stored.data!)).content;
  const dm = content.dataMessage!;
  assert.equal(dm.body, 'answer');
  assert.equal(dm.profile?.displayName, 'Me');
  assert.equal(dm.blocksCommunityMessageRequests, true);
  assert.equal(dm.attachments![0].url, `${sogs.base}/room/lobby/file/${stored.files[0]}`);
  assert.equal(dm.attachments![0].key?.length ?? 0, 0, 'no key: not encrypted');
  assert.equal(dm.attachments![0].fileName, 'p.jpg');
  assert.equal(Number(dm.quote!.id), Math.floor(theirs.posted * 1000));
  assert.equal(dm.quote!.author, blindedOf(alice, sogs));
  // the next poll brings it back: not shown twice
  await poll(client, sogs);
  assert.equal(client.getMessages(id).filter(m => m.body === 'answer').length, 1);
});

test('a post whose answer was lost is recognised when the poll brings it', async () => {
  const { client, sogs } = await setup();
  sogs.addRoom({ token: 'lobby' });
  const id = await client.communities.join(sogs.url('lobby'));
  const real = sogs.attach.bind(sogs);
  void real;
  // the server stores it, but the answer never arrives
  const net = client.net.serverRequest;
  client.net.serverRequest = (async (...a: Parameters<typeof net>) => {
    const r = await net(...a);
    if (a[1].endpoint.endsWith('/message') && a[1].method === 'POST') throw new Error('timed out');
    return r;
  }) as typeof net;
  const msg = await client.sendMessage(id, { body: 'lost answer' });
  await settle();
  assert.equal(msg.status, 'failed');
  client.net.serverRequest = net;
  await poll(client, sogs);
  const mine = client.getMessages(id).filter(m => m.body === 'lost answer');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].status, 'sent');
  assert.equal(mine[0].serverId, sogs.msgs.get('lobby')!.at(-1)!.id);
});

test('reactions: added and removed on the server, shown at once, counted beyond the reactors listed', async () => {
  const { client, sogs } = await setup();
  const alice = poster('Alice');
  sogs.addRoom({ token: 'lobby' });
  const m = post(sogs, 'lobby', alice, 'react to me', { at: Date.now() - 1000 });
  for (let i = 0; i < 7; i++) sogs.react('lobby', m.id, `15${String(i).repeat(64)}`, '🎉');
  const id = await client.communities.join(sogs.url('lobby'));
  const msg = client.getMessages(id)[0];
  assert.equal(msg.reactionCounts!['🎉'], 7);
  assert.equal(msg.reactions!['🎉'].length, 5, 'the server lists 5 reactors');
  await client.react(msg.id, '🎉');
  const me = client.meIn(id);
  assert.equal(msg.reactionCounts!['🎉'], 8);
  assert.equal(msg.reactions!['🎉'][0], me);
  assert.ok(sogs.msgs.get('lobby')![0].reactions.get('🎉')!.reactors.includes(me));
  await poll(client, sogs);
  assert.equal(client.getMessages(id)[0].reactionCounts!['🎉'], 8);
  assert.equal(client.getMessages(id)[0].reactions!['🎉'][0], me, 'we are listed first');
  assert.equal(client.getMessages(id)[0].reactions!['🎉'].length, 5);
  await client.react(msg.id, '🎉');
  assert.equal(client.getMessages(id)[0].reactionCounts!['🎉'], 7);
  assert.ok(!sogs.msgs.get('lobby')![0].reactions.get('🎉')!.reactors.includes(me));
  await client.react(msg.id, '😂');
  await poll(client, sogs);
  assert.deepEqual(Object.keys(client.getMessages(id)[0].reactionCounts!), ['🎉', '😂']);
});

test('deleting: our own messages, and anyone\'s as a moderator', async () => {
  const { client, sogs } = await setup();
  const alice = poster('Alice');
  const room = sogs.addRoom({ token: 'lobby' });
  post(sogs, 'lobby', alice, 'not mine', { at: Date.now() - 1000 });
  const id = await client.communities.join(sogs.url('lobby'));
  const mine = await client.sendMessage(id, { body: 'mine' });
  await settle();
  const theirs = client.getMessages(id).find(m => m.body === 'not mine')!;
  assert.equal(client.canDeleteForEveryone(mine.id), true);
  assert.equal(client.canDeleteForEveryone(theirs.id), false);
  await client.deleteForEveryone(mine.id);
  assert.ok(!client.getMessages(id).some(m => m.body === 'mine'));
  assert.ok(sogs.msgs.get('lobby')!.find(x => x.id === mine.serverId)!.deleted);

  // made a moderator: the next poll brings the new details
  sogs.touchRoom('lobby', { moderators: [client.meIn(id)] });
  void room;
  await poll(client, sogs);
  assert.equal(client.communities.isModerator(id), true);
  assert.equal(client.canDeleteForEveryone(theirs.id), true);
  await client.deleteForEveryone(theirs.id);
  assert.deepEqual(client.getMessages(id), []);
});

test('read-only rooms and rooms without uploads', async () => {
  const { client, sogs } = await setup();
  sogs.addRoom({ token: 'news', write: false, upload: false });
  sogs.addRoom({ token: 'chat', write: true, upload: false });
  const news = await client.communities.join(sogs.url('news'));
  const chat = await client.communities.join(sogs.url('chat'));
  assert.equal(client.canWrite(news), false);
  await assert.rejects(client.sendMessage(news, { body: 'hi' }), /You don't have write permissions in this community/);
  assert.equal(client.canWrite(chat), true);
  assert.equal(client.canSendAttachments(chat), false);
  await assert.rejects(client.sendMessage(chat, { body: 'x', files: [{ data: randomBytes(10), contentType: 'image/png' }] }), /attachments/);
  // given the write permission later
  sogs.rooms.get('news')!.write = true;
  await poll(client, sogs);
  assert.equal(client.canWrite(news), true);
  assert.deepEqual(client.expirationModes(news), ['off']);
  assert.equal(client.canChangeExpiration(news), false);
});

test('joining: invalid links, rooms joined already, servers too old, unknown rooms, wrong keys', async () => {
  const { client, sogs } = await setup();
  sogs.addRoom({ token: 'lobby' });
  await assert.rejects(client.communities.join('https://chat.example.org/lobby'), (e: unknown) => e instanceof CommunityError && e.kind === 'invalid');
  await assert.rejects(client.communities.join('not a url'), (e: unknown) => e instanceof CommunityError && e.kind === 'invalid');
  await assert.rejects(client.communities.join(sogs.url('nothere')), (e: unknown) => e instanceof CommunityError && e.kind === 'failed' && /does not exist/.test(e.detail ?? ''));
  await assert.rejects(client.communities.join(`${sogs.base}/lobby?public_key=${'ab'.repeat(32)}`), (e: unknown) => e instanceof CommunityError && e.kind === 'failed');
  await client.communities.join(sogs.url('lobby'));
  await assert.rejects(client.communities.join(sogs.url('LOBBY')), (e: unknown) => e instanceof CommunityError && e.kind === 'joined');
  const old = new FakeSogs('old.example.org');
  old.capabilities = ['sogs'];
  old.addRoom({ token: 'main' });
  old.attach(client);
  await assert.rejects(client.communities.join(old.url('main')), (e: unknown) => e instanceof CommunityError && /too old/.test(e.detail ?? ''));
});

test('joined communities sync to our other devices, with their read position, and leaving does too', async () => {
  const swarm = new FakeSwarm();
  const seed = randomBytes(32);
  const { client: a } = await device(swarm, seed, { name: 'Me', restoring: false });
  await sync(a);
  const { client: b } = await device(swarm, seed, { name: 'Me', restoring: true });
  await sync(b);
  const sogs = new FakeSogs('chat.example.org');
  for (const c of [a, b]) {
    sogs.attach(c);
    c.communities.autoPoll = false;
    c.communities.start();
    running.push(c);
  }
  const alice = poster('Alice');
  sogs.addRoom({ token: 'lobby', name: 'Lobby' });
  post(sogs, 'lobby', alice, 'before', { at: Date.now() - 10_000 });
  const id = await a.communities.join(sogs.url('lobby'));
  a.setPinned(id, true);
  post(sogs, 'lobby', alice, 'after', { at: Date.now() - 1000 });
  await poll(a, sogs);
  a.markRead(id);
  a.flushConfigSync();
  await a.pushConfigs();
  const entries = userGroupsCommunities((a as unknown as { userConfigs: Record<number, never> }).userConfigs[5]);
  assert.deepEqual(entries.map(e => [e.base, e.room, e.pubkey, e.priority]), [[sogs.base, 'lobby', sogs.pubkey, 1]]);

  await sync(b);
  await settle();
  const cb = b.convos.get(id);
  assert.ok(cb, 'joined on the other device');
  assert.equal(cb!.priority, 1);
  assert.deepEqual(b.getMessages(id).map(m => m.body), ['before', 'after']);
  assert.equal(cb!.unread, 0, 'read on the first device');
  assert.equal(volatileGetAllCommunities((b as unknown as { userConfigs: Record<number, never> }).userConfigs[4]).length, 1);

  await a.leaveCommunity(id);
  assert.equal(a.convos.get(id), undefined);
  assert.deepEqual(a.getMessages(id), []);
  await a.pushConfigs();
  await sync(b);
  assert.equal(b.convos.get(id), undefined, 'left on the other device too');
  assert.equal(b.communities.get(id), undefined);
});

test('several rooms of a server are polled in one batch; a full page means there is more', async () => {
  const { client, sogs } = await setup();
  const alice = poster('Alice');
  sogs.addRoom({ token: 'one' });
  sogs.addRoom({ token: 'two' });
  post(sogs, 'one', alice, 'old', { at: Date.now() - 2000_000 });
  const one = await client.communities.join(sogs.url('one'));
  const two = await client.communities.join(sogs.url('two'));
  const t = Date.now() + 1000;
  for (let i = 0; i < 130; i++) post(sogs, 'one', alice, `m${i}`, { at: t + i * 1000 });
  post(sogs, 'two', alice, 'other room', { at: t });
  const before = sogs.requests.length;
  assert.equal(await client.communities.pollServer(sogs.base), true, 'more to fetch');
  assert.equal(sogs.requests.length - before, 1, 'one request for the server');
  assert.equal(await client.communities.pollServer(sogs.base), false);
  assert.equal(client.getMessages(one).length, 131);
  assert.equal(client.convos.get(one)!.unread, 130);
  assert.deepEqual(client.getMessages(two).map(m => m.body), ['other room']);
});

test('state survives a restart (rooms, read positions, profiles), and leaving forgets the members of a server', async () => {
  const { client, sogs } = await setup();
  const alice = poster('Alice');
  sogs.addRoom({ token: 'lobby' });
  post(sogs, 'lobby', alice, 'hi', { at: Date.now() - 1000 });
  const id = await client.communities.join(sogs.url('lobby'));
  await client.flush();
  const saved = await client.vault.getJSON<ReturnType<typeof client.communities.export>>('communities');
  const profiles = await client.vault.getJSON<ReturnType<typeof client.communities.exportProfiles>>('community-profiles');
  assert.equal(saved!.rooms.length, 1);
  assert.ok(profiles!.some(([k, p]) => k === blindedOf(alice, sogs) && p.name === 'Alice'));
  assert.ok(saved!.rooms[0].seqno > 0);
  await client.leaveCommunity(id);
  assert.equal(client.communities.exportProfiles().length, 0);
  assert.equal(client.communities.export().rooms.length, 0);
});

test('mentions show names: "@You" for our blinded ID, the names members gave, shortened IDs otherwise', async () => {
  const { client, sogs } = await setup();
  const alice = poster('Alice');
  sogs.addRoom({ token: 'lobby' });
  const stranger = `15${'ab'.repeat(32)}`;
  const id = await client.communities.join(sogs.url('lobby'));
  post(sogs, 'lobby', alice, `hey @${client.meIn(id)} and @${stranger}!`, { at: Date.now() + 1000 });
  await poll(client, sogs);
  const msg = client.getMessages(id).at(-1)!;
  assert.equal(client.withMentionNames(msg.body!), `hey @You and @(15ab...abab)!`);
  assert.equal(client.withMentionNames(`@${blindedOf(alice, sogs)}`), '@Alice');
  // (not an ID: a longer run of hex digits)
  assert.equal(client.withMentionNames(`@${'1'.repeat(70)}`), `@${'1'.repeat(70)}`);
});

// ------------------------------------------------------------- message requests from communities

async function two(opts: { bobTakesRequests: boolean }) {
  const swarm = new FakeSwarm();
  const sogs = new FakeSogs('chat.example.org');
  sogs.addRoom({ token: 'lobby', name: 'Lobby' });
  const people = [];
  for (const name of ['Alice', 'Bob']) {
    const { client } = await device(swarm, randomBytes(32), { name, restoring: false });
    await sync(client);
    sogs.attach(client);
    client.communities.autoPoll = false;
    client.communities.start();
    running.push(client);
    people.push(client);
  }
  const [alice, bob] = people;
  bob.setCommunityMessageRequests(opts.bobTakesRequests);
  const room = await alice.communities.join(sogs.url('lobby'));
  await bob.communities.join(sogs.url('lobby'));
  // bob says something, so alice knows him (and whether he takes requests)
  await bob.sendMessage(room, { body: 'hi all, Bob here' });
  await settle();
  await poll(alice, sogs);
  const bobBlinded = bob.meIn(room);
  return { swarm, sogs, alice, bob, room, bobBlinded };
}

test('community message requests: alice writes to bob by his blinded ID; bob gets a request from her Account ID; his answer joins the chats', async () => {
  const { swarm, sogs, alice, bob, room, bobBlinded } = await two({ bobTakesRequests: true });
  assert.equal(alice.communities.takesRequests(bobBlinded), true);
  const chat = alice.startBlindedConversation(room, bobBlinded);
  assert.equal(chat, bobBlinded);
  assert.equal(alice.displayName(chat), 'Bob');
  assert.equal(alice.isOutgoingRequest(chat), true);
  await assert.rejects(alice.sendMessage(chat, { body: 'x', files: [{ data: randomBytes(5), contentType: 'image/png' }] }), /attachments/);
  const sent = await alice.sendMessage(chat, { body: 'Hi Bob, from the lobby' });
  await settle();
  assert.equal(sent.status, 'sent', sent.error);
  assert.ok(sogs.dms.some(d => d.recipient === bobBlinded), 'through the inbox');
  assert.ok(alice.conversationList().some(c => c.id === chat));

  // bob: a message request from alice's Account ID (revealed by the message)
  await poll(bob, sogs);
  await settle();
  const req = bob.requestList().find(c => c.id === alice.sessionId);
  assert.ok(req, 'a message request');
  assert.deepEqual(bob.getMessages(alice.sessionId).map(m => m.body), ['Hi Bob, from the lobby']);
  assert.equal(bob.displayName(alice.sessionId), 'Alice');
  assert.equal(bob.communities.resolveBlinded(alice.meIn(room)), alice.sessionId);

  // bob answers (accepting the request, through the swarm): alice now has one chat with bob's Account ID
  await bob.sendMessage(alice.sessionId, { body: 'Hello Alice!' });
  await settle();
  await sync(alice);
  await settle();
  assert.equal(alice.convos.get(chat), undefined, 'the blinded chat is gone');
  const merged = alice.getMessages(bob.sessionId).filter(m => m.kind === 'visible').map(m => [m.body, m.outgoing]);
  assert.deepEqual(merged, [
    ['Hi Bob, from the lobby', true],
    ['Hello Alice!', false],
  ]);
  assert.ok(alice.getMessages(bob.sessionId).some(m => m.kind === 'request-accepted'));
  assert.equal(alice.isFriend(bob.sessionId), true);
  assert.equal(alice.communities.resolveBlinded(bobBlinded), bob.sessionId);
  void swarm;
});

test("community message requests: none from people who turned them off; none taken when we turned them off", async () => {
  const { sogs, alice, bob, room, bobBlinded } = await two({ bobTakesRequests: false });
  assert.equal(alice.communities.takesRequests(bobBlinded), false);
  const chat = alice.startBlindedConversation(room, bobBlinded);
  assert.equal(alice.canWrite(chat), false);
  await assert.rejects(alice.sendMessage(chat, { body: 'hello?' }), /message requests from Community conversations turned off/);
  // they turn them on: their next post says so
  bob.setCommunityMessageRequests(true);
  await bob.sendMessage(room, { body: 'now open to requests' });
  await settle();
  await poll(alice, sogs);
  assert.equal(alice.communities.takesRequests(bobBlinded), true);
  // and bob, off again, does not look at his inbox
  bob.setCommunityMessageRequests(false);
  await alice.sendMessage(chat, { body: 'hello!' });
  await settle();
  const before = sogs.requests.length;
  await poll(bob, sogs);
  assert.ok(!sogs.requests.slice(before).some(r => r.path.includes('/inbox')));
  assert.equal(bob.requestList().length, 0);
  bob.setCommunityMessageRequests(true);
  await poll(bob, sogs);
  await settle();
  assert.equal(bob.requestList().length, 1, 'fetched once turned on');
});

test('community message requests: what we sent comes back from the outbox on another device; the setting is synced', async () => {
  const swarm = new FakeSwarm();
  const sogs = new FakeSogs('chat.example.org');
  sogs.addRoom({ token: 'lobby' });
  const seed = randomBytes(32);
  const { client: a } = await device(swarm, seed, { name: 'Me', restoring: false });
  await sync(a);
  const { client: bob } = await device(swarm, randomBytes(32), { name: 'Bob', restoring: false });
  await sync(bob);
  for (const c of [a, bob]) {
    sogs.attach(c);
    c.communities.autoPoll = false;
    c.communities.start();
    running.push(c);
  }
  bob.setCommunityMessageRequests(true);
  const room = await a.communities.join(sogs.url('lobby'));
  await bob.communities.join(sogs.url('lobby'));
  await bob.sendMessage(room, { body: 'Bob here' });
  await settle();
  await poll(a, sogs);
  const chat = a.startBlindedConversation(room, bob.meIn(room));
  await a.sendMessage(chat, { body: 'sent from the first device' });
  a.setCommunityMessageRequests(true);
  await settle();
  await a.pushConfigs();

  const { client: b } = await device(swarm, seed, { name: 'Me', restoring: true });
  sogs.attach(b);
  b.communities.autoPoll = false;
  b.communities.start();
  running.push(b);
  await sync(b);
  await settle();
  assert.equal(b.settings.communityMessageRequests, true, 'synced in UserProfile');
  assert.ok(b.communities.get(room), 'the community came with UserGroups');
  await poll(b, sogs);
  await settle();
  assert.deepEqual(b.getMessages(chat).map(m => [m.body, m.outgoing]), [['sent from the first device', true]]);
  assert.equal(b.convos.get(chat)?.approved, true);
});

test('admins: promoting and demoting admins, the room details and picture; moderators: bans, clearing a reaction', async () => {
  const { client, sogs } = await setup();
  const alice = poster('Alice');
  const room = sogs.addRoom({ token: 'lobby', name: 'Lobby' });
  const m = post(sogs, 'lobby', alice, 'hello', { at: Date.now() - 1000 });
  sogs.react('lobby', m.id, blindedOf(alice, sogs), '🎉');
  const id = await client.communities.join(sogs.url('lobby'));
  const me = client.meIn(id);
  await assert.rejects(client.communities.setAdmins(id, [blindedOf(alice, sogs)], true), /Admin promotion failed/);
  room.admins.push(me);
  room.infoUpdates++;
  await poll(client, sogs);
  assert.equal(client.communities.isAdmin(id), true);

  await client.communities.setAdmins(id, [blindedOf(alice, sogs)], true);
  await poll(client, sogs);
  assert.equal(client.communities.role(id, blindedOf(alice, sogs)), 'admin');
  await client.communities.setAdmins(id, [blindedOf(alice, sogs)], false);
  await poll(client, sogs);
  assert.equal(client.communities.role(id, blindedOf(alice, sogs)), null);
  await assert.rejects(client.communities.setAdmins(id, ['nope'], true), /invalid/);

  await client.communities.updateRoom(id, { name: 'The New Lobby', description: 'Be nice' });
  await assert.rejects(client.communities.updateRoom(id, { name: 'x'.repeat(101) }), /shorter community name/);
  await assert.rejects(client.communities.updateRoom(id, { name: ' ' }), /enter a community name/);
  const pic = randomBytes(400);
  await client.communities.setRoomImage(id, pic);
  await poll(client, sogs);
  await settle();
  assert.equal(client.displayName(id), 'The New Lobby');
  assert.equal(client.communities.get(id)!.description, 'Be nice');
  assert.deepEqual(await client.getAvatarBytes(id), pic);

  const msg = client.getMessages(id)[0];
  await client.communities.clearReactions(msg, '🎉');
  assert.equal(msg.reactions, undefined);
  assert.equal(sogs.msgs.get('lobby')![0].reactions.size, 0);

  await client.communities.ban(id, blindedOf(alice, sogs), true);
  assert.ok(sogs.banned.has(blindedOf(alice, sogs)));
  await poll(client, sogs);
  assert.deepEqual(client.getMessages(id), [], 'banned and deleted');
  await client.communities.unban(id, blindedOf(alice, sogs));
  assert.ok(!sogs.banned.has(blindedOf(alice, sogs)));
});

test('notifications: All Messages, Mentions Only (mentions of us, answers to us), Mute (not counted as unread)', async () => {
  const swarm = new FakeSwarm();
  const vault = await Vault.create(new MemoryBackend(), 'pw', { ops: 1, mem: 8 * 1024 * 1024 });
  const notes: Array<{ title: string; body: string }> = [];
  const client = attach(await SessionClient.createAccount(vault, offline, randomBytes(32), { displayName: 'Me', restoring: false }, { notify: n => notes.push(n), isVisible: () => false }), swarm);
  await sync(client);
  client.updateSettings({ notifications: true, notificationContent: 'message' });
  const sogs = new FakeSogs('chat.example.org');
  sogs.attach(client);
  client.communities.autoPoll = false;
  client.communities.start();
  running.push(client);
  const alice = poster('Alice');
  sogs.addRoom({ token: 'lobby', name: 'Lobby' });
  const id = await client.communities.join(sogs.url('lobby'));
  const me = client.meIn(id);
  let t = Date.now() + 1000;
  const say = async (body: string, quote?: { id: number; author: string }) => {
    post(sogs, 'lobby', alice, body, { at: (t += 1000), quote });
    await poll(client, sogs);
  };
  assert.equal(client.notifySetting(id), 'all');
  assert.equal(client.canSetNotify(id), true);
  assert.equal(client.canSetNotify(client.sessionId), false, 'not Note to Self');
  await say('plain one');
  assert.deepEqual(notes.map(n => n.body), ['Alice: plain one']);

  client.setNotify(id, 'mentions_only');
  await say('plain two');
  await say(`hey @${me}`);
  const mine = await client.sendMessage(id, { body: 'my question' });
  await settle();
  await say('the answer', { id: mine.sentAt, author: me });
  assert.deepEqual(notes.map(n => n.body), ['Alice: plain one', 'Alice: hey @You', 'Alice: the answer']);

  client.setNotify(id, 'disabled');
  const before = client.totalUnread();
  await say(`@${me} muted`);
  assert.equal(notes.length, 3);
  assert.ok(client.convos.get(id)!.unread > 0);
  assert.equal(client.totalUnread(), 0, 'muted chats are not counted');
  assert.ok(before >= 0);
  client.setNotify(id, 'all');
  assert.ok(client.totalUnread() > 0);
});
