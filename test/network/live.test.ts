// Live test against the real Session network, through the local relay.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, ChildProcess } from 'node:child_process';
import { sodiumReady } from '../../src/core/sodium';
import { fromBase64, randomBytes, utf8, fromUtf8 } from '../../src/core/bytes';
import { identityFromSeed } from '../../src/core/keys';
import { DEFAULT_RELAYS, WispTransport } from '../../src/core/net/wispTransport';
import { Network } from '../../src/core/net/network';
import { NS, TTL, checkSwarmDeletion, deleteBeforeRequest, retrieveRequest, storeRequest } from '../../src/core/net/swarmApi';
import { decode1o1, encodeFor1o1 } from '../../src/core/protocol';
import { SessionProtos } from '../../src/core/proto';
import { downloadFromFileServer, parseFileUrl, uploadToFileServer } from '../../src/core/net/fileServer';
import { AttachmentDomain, attachmentDecrypt, attachmentEncrypt } from '../../src/core/attachments';

const PORT = 18000 + Math.floor(Math.random() * 1000);
let relay: ChildProcess;
let net: Network;

before(async () => {
  await sodiumReady();
  relay = spawn(process.execPath, ['server/relay.mjs', '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((resolve, reject) => {
    relay.stdout!.on('data', d => {
      if (String(d).includes('listening')) resolve();
    });
    relay.on('exit', c => reject(new Error(`relay exited ${c}`)));
  });
  net = new Network(new WispTransport([`ws://127.0.0.1:${PORT}/wisp/`]), (l, m) => {
    if (l !== 'debug') console.log(`[net:${l}] ${m}`);
  });
});

after(() => {
  relay?.kill();
});

test('snode pool (seed node, then the consensus of 3 service nodes), onion paths and network time', async () => {
  await net.ensurePool();
  assert.ok(net.poolSize > 100, `pool size ${net.poolSize}`);
  assert.equal(net.poolSource, 'seed', 'the first list comes from a seed node');
  // a refresh asks service nodes (through onion paths), like session-desktop
  await net.ensurePool(true);
  assert.equal(net.poolSource, 'snodes');
  assert.ok(net.poolSize > 100, `pool size ${net.poolSize}`);
  await net.syncTime();
  assert.ok(Math.abs(net.now() - Date.now()) < 5 * 60 * 1000);
  const paths = net.getPathsForDisplay();
  assert.ok(paths.length >= 1);
  assert.equal(paths[0].length, 3);
  console.log('onion paths:', JSON.stringify(paths.map(p => p.map(n => n.ip))));
});

test('A -> B 1o1 message via swarm store + authenticated retrieve', async () => {
  const a = identityFromSeed(randomBytes(32));
  const b = identityFromSeed(randomBytes(32));
  const ts = net.now();
  const content = SessionProtos.Content.encode({
    sigTimestamp: ts,
    dataMessage: { body: `live test ${ts}`, profile: { displayName: 'Alice (test)' } },
  }).finish();
  const wire = encodeFor1o1(content, a, ts, b.sessionId);
  const stored = await net.swarmBatch(b.sessionId, () => [storeRequest(b.sessionId, wire, TTL.CONTENT, net.now())]);
  assert.equal(stored.results[0].code, 200, JSON.stringify(stored.results[0]));
  console.log('store result', JSON.stringify(stored.results[0].body).slice(0, 200));

  let found = null as ReturnType<typeof decode1o1> | null;
  for (let i = 0; i < 10 && !found; i++) {
    const { results } = await net.swarmBatch(b.sessionId, () => [retrieveRequest(b, NS.Default, '', net.now())]);
    assert.equal(results[0].code, 200, JSON.stringify(results[0]));
    const msgs = (results[0].body.messages as Array<{ hash: string; data: string }>) ?? [];
    for (const m of msgs) {
      const d = decode1o1(fromBase64(m.data), b);
      if (d.content.dataMessage?.body === `live test ${ts}`) found = d;
    }
    if (!found) await new Promise(r => setTimeout(r, 1500));
  }
  assert.ok(found, 'message not retrieved');
  assert.equal(found!.senderSessionId, a.sessionId);
  assert.equal(found!.envelopeTimestamp, ts);
  assert.equal(found!.content.dataMessage!.profile!.displayName, 'Alice (test)');
});

test('delete_before deletes the older messages of our swarm, confirmed by the nodes with signatures (duress "delete chats")', async () => {
  const a = identityFromSeed(randomBytes(32));
  const b = identityFromSeed(randomBytes(32));
  const store = async (body: string) => {
    const ts = net.now();
    const content = SessionProtos.Content.encode({ sigTimestamp: ts, dataMessage: { body } }).finish();
    const r = await net.swarmBatch(b.sessionId, () => [storeRequest(b.sessionId, encodeFor1o1(content, a, ts, b.sessionId), TTL.CONTENT, net.now())]);
    assert.equal(r.results[0].code, 200);
  };
  const bodies = async () => {
    const { results } = await net.swarmBatch(b.sessionId, () => [retrieveRequest(b, NS.Default, '', net.now())]);
    assert.equal(results[0].code, 200);
    return ((results[0].body.messages as Array<{ data: string }>) ?? []).map(m => decode1o1(fromBase64(m.data), b).content.dataMessage?.body).sort();
  };
  await store('old 1');
  await store('old 2');
  await new Promise(r => setTimeout(r, 2500));
  const before = net.now();
  await new Promise(r => setTimeout(r, 2500));
  await store('after the wipe');
  for (let i = 0; i < 10 && (await bodies()).length < 3; i++) await new Promise(r => setTimeout(r, 1500));
  assert.deepEqual(await bodies(), ['after the wipe', 'old 1', 'old 2']);

  const { results } = await net.swarmBatch(b.sessionId, () => [deleteBeforeRequest(b, NS.Default, before)]);
  assert.equal(results[0].code, 200, JSON.stringify(results[0]).slice(0, 300));
  const check = checkSwarmDeletion(b.sessionId, before, results[0].body);
  console.log('delete_before:', JSON.stringify(check));
  assert.ok(check.confirmed >= 3, 'the swarm members confirmed with valid signatures');
  assert.equal(check.deleted, 2);
  for (let i = 0; i < 3; i++) assert.deepEqual(await bodies(), ['after the wipe'], 'only the newer message is left, on every node');
});

test('attachment upload/download through the file server (deterministic encryption)', async () => {
  const a = identityFromSeed(randomBytes(32));
  const data = utf8(`attachment payload ${Date.now()} ${'x'.repeat(5000)}`);
  const { encrypted, key } = attachmentEncrypt(a.seed, data, AttachmentDomain.ATTACHMENT);
  const up = await uploadToFileServer(net, encrypted);
  console.log('uploaded', up.url, 'expires', up.expiresMs && new Date(up.expiresMs).toISOString());
  assert.ok(parseFileUrl(up.url)?.deterministic);
  const down = await downloadFromFileServer(net, up.url);
  assert.equal(down.length, encrypted.length);
  assert.equal(fromUtf8(attachmentDecrypt(down, key)), fromUtf8(data));
});

test('the default public relays (Wasmer, then AnuraOS) reach the network, and the second takes over when the first fails', async () => {
  for (const relays of [[DEFAULT_RELAYS[0]], [DEFAULT_RELAYS[1]], ['wss://relay.invalid/', ...DEFAULT_RELAYS.slice(1)]]) {
    const t = new WispTransport(relays);
    const n = new Network(t);
    try {
      await n.ensurePool();
      assert.ok(n.poolSize > 100, `pool size ${n.poolSize}`);
      const id = identityFromSeed(randomBytes(32));
      const { results } = await n.swarmBatch(id.sessionId, () => [retrieveRequest(id, NS.Default, '', n.now())]);
      assert.equal(results[0].code, 200);
      assert.equal(t.status.relay, relays[relays.length - 1], 'the relay that answered');
      console.log(`relay ${t.status.relay}: ${n.stats.onionRequests} onion requests`);
    } finally {
      t.close();
    }
  }
});
