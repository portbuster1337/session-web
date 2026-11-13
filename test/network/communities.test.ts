// Communities on the live network: Session's own community server, through the local relay, with
// full SessionClients (one joins from a link, the other gets it from the synced config).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, ChildProcess } from 'node:child_process';
import { sodiumReady } from '../../src/core/sodium';
import { randomBytes } from '../../src/core/bytes';
import { WispTransport } from '../../src/core/net/wispTransport';
import { MemoryBackend, Vault } from '../../src/core/vault';
import { SessionClient } from '../../src/client/client';
import { SESSION_SOGS, communityUrl } from '../../src/core/sogs';
import { CommunityError } from '../../src/client/communities';
import { sogsRequest } from '../../src/core/net/sogsApi';

const PORT = 19000 + Math.floor(Math.random() * 1000);
let relay: ChildProcess;
const clients: Array<SessionClient> = [];
const KDF = { ops: 1, mem: 8 * 1024 * 1024 };

async function newClient(seed: Uint8Array, name: string | undefined, restoring = false) {
  const vault = await Vault.create(new MemoryBackend(), 'test password', KDF);
  const c = await SessionClient.createAccount(vault, new WispTransport([`ws://127.0.0.1:${PORT}/wisp/`]), seed, { displayName: name, restoring }, {
    log: (l, m) => {
      if (l === 'warn' || l === 'error') console.log(`[${name ?? 'restored'}:${l}] ${m}`);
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

test("Session's communities: the list of rooms, joining one, its messages and image, syncing to another device, leaving", async () => {
  const seed = randomBytes(32);
  const a = await newClient(seed, 'Community Tester');
  await waitFor('online', () => a.netStatus === 'online');
  await waitFor('configs synced', () => !a.needsConfigPush() && (a as unknown as { configs: { synced?: boolean } }).configs.synced);

  const rooms = await a.communities.defaultRooms();
  console.log(`rooms of ${SESSION_SOGS.base}: ${rooms.map(r => `${r.token} (${r.activeUsers} active)`).join(', ')}`);
  const room = rooms.find(r => r.token === 'session-updates') ?? rooms[0];
  assert.ok(room, 'Session has rooms');
  if (room.imageId !== undefined) {
    const img = await a.communities.defaultRoomImage(room.token, room.imageId);
    assert.ok(img && img.length > 100, 'its image');
  }

  const id = await a.communities.join(room.url);
  assert.equal(id, `${SESSION_SOGS.base}/${room.token}`);
  const msgs = a.getMessages(id);
  console.log(`joined ${id}: ${msgs.length} messages, newest: ${JSON.stringify(msgs.at(-1)?.body?.slice(0, 80))}`);
  assert.ok(msgs.length > 0, 'its recent messages');
  assert.ok(msgs.every(m => m.serverId !== undefined && /^15[0-9a-f]{64}$/.test(m.author)));
  assert.ok(msgs.some(m => a.authorName(m.author) !== m.author), 'the names of who wrote them');
  const r = a.communities.get(id)!;
  assert.equal(r.read, true);
  assert.equal(r.write, false, "Session's announcement rooms are read-only");
  assert.equal(a.canWrite(id), false);
  await waitFor('room image', () => a.convos.get(id)?.avatar?.state === 'ready');
  const withFiles = msgs.filter(m => m.attachments.length);
  if (withFiles.length) await waitFor('files downloaded', () => withFiles.every(m => m.attachments.every(x => x.state === 'ready')));
  await assert.rejects(a.communities.join(communityUrl({ base: 'http://open.getsession.org', room: room.token.toUpperCase(), pubkey: SESSION_SOGS.pubkey })), (e: unknown) => e instanceof CommunityError && e.kind === 'joined');

  // a poll of the server
  assert.equal(typeof (await a.communities.pollServer(SESSION_SOGS.base)), 'boolean');

  // reactions are sent with the emoji in the signed path, as it is (UTF-8): the server checks that
  // signature like it does for PUT/DELETE of a reaction (here only the list of who reacted is read)
  const reacted = a.getMessages(id).find(m => m.reactionCounts && Object.keys(m.reactionCounts).length);
  if (reacted) {
    const emoji = Object.keys(reacted.reactionCounts!)[0];
    const res = await sogsRequest(a.net, a.id, { base: SESSION_SOGS.base, pubkey: SESSION_SOGS.pubkey }, { method: 'GET', path: `/room/${room.token}/reactors/${reacted.serverId}/${emoji}?limit=2` });
    assert.equal(res.code, 200, `reactors of ${emoji}`);
    assert.ok(Array.isArray(res.json) && (res.json as Array<unknown>).length > 0);
  }

  // the other device gets it from the synced UserGroups config
  await waitFor('config pushed', () => !a.needsConfigPush());
  const b = await newClient(seed, undefined, true);
  await waitFor('joined on the other device', () => b.communities.get(id) && b.getMessages(id).length > 0, 180000);
  assert.equal(b.convos.get(id)?.unread, 0);

  await a.leaveCommunity(id);
  assert.equal(a.convos.get(id), undefined);
  await waitFor('left config pushed', () => !a.needsConfigPush());
  b.pollNow();
  await waitFor('left on the other device', () => !b.communities.get(id), 180000);
});

// Session's own server takes no messages to blinded IDs (POST /inbox answers 404), so this one, a
// community server listed on sessioncommunities.online that does (the test accounts only write to
// each other's inbox there; nothing is posted). COMMUNITY_DM_URL can name another.
const DM_URL = process.env.COMMUNITY_DM_URL ?? 'http://89.125.255.90/humantius?public_key=a74f6a7872fe59997db4da5d6f5f1455d9ec384148d899bfb669ddbe95e03b6c';

test('community message requests: one test account writes to another by its blinded ID; the answer joins the chats', async t => {
  const alice = await newClient(randomBytes(32), 'Blinded Alice');
  const bob = await newClient(randomBytes(32), 'Blinded Bob');
  await waitFor('online', () => alice.netStatus === 'online' && bob.netStatus === 'online');
  await waitFor('configs synced', () => [alice, bob].every(c => (c as unknown as { configs: { synced?: boolean } }).configs.synced));
  bob.setCommunityMessageRequests(true);
  let room: string;
  try {
    room = await alice.communities.join(DM_URL);
  } catch (e) {
    t.skip(`the community server is not reachable: ${(e as CommunityError).detail ?? (e as Error).message}`);
    return;
  }
  await bob.communities.join(DM_URL);
  const bobBlinded = bob.meIn(room);
  // (the server delivers to blinded IDs it has seen: bob's joining made it see his)
  const chat = alice.startBlindedConversation(room, bobBlinded);
  const sent = await alice.sendMessage(chat, { body: 'Hello Bob, through the inbox' });
  await waitFor('sent through the inbox', () => sent.status === 'sent' || sent.status === 'failed');
  assert.equal(sent.status, 'sent', sent.error);
  bob.pollNow();
  const req = await waitFor('the request at bob', () => bob.requestList().find(c => c.id === alice.sessionId), 120000);
  assert.ok(req);
  assert.deepEqual(bob.getMessages(alice.sessionId).map(m => m.body), ['Hello Bob, through the inbox']);
  await bob.sendMessage(alice.sessionId, { body: 'Hi Alice, from my Account ID' });
  await waitFor('the answer at alice', () => alice.getMessages(bob.sessionId).some(m => m.body === 'Hi Alice, from my Account ID'), 120000);
  assert.equal(alice.convos.get(chat), undefined, 'one chat');
  assert.deepEqual(
    alice.getMessages(bob.sessionId).filter(m => m.kind === 'visible').map(m => m.body),
    ['Hello Bob, through the inbox', 'Hi Alice, from my Account ID']
  );
  await alice.leaveCommunity(room);
  await bob.leaveCommunity(room);
});
