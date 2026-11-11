// Two full SessionClient instances talking over the real Session network through the local relay.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, ChildProcess } from 'node:child_process';
import { sodiumReady } from '../../src/core/sodium';
import { randomBytes, utf8 } from '../../src/core/bytes';
import { WispTransport } from '../../src/core/net/wispTransport';
import { MemoryBackend, Vault } from '../../src/core/vault';
import { SessionClient } from '../../src/client/client';
import { generateMnemonic, seedFromMnemonic } from '../../src/core/mnemonic';

const PORT = 19000 + Math.floor(Math.random() * 1000);
let relay: ChildProcess;
const clients: Array<SessionClient> = [];

const KDF = { ops: 1, mem: 8 * 1024 * 1024 }; // fast KDF for tests only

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

async function waitFor<T>(what: string, fn: () => T | undefined | null | false, timeoutMs = 90000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${what}`);
    await new Promise(r => setTimeout(r, 500));
  }
}

// a tiny valid PNG (1x1 red pixel)
const PNG = Uint8Array.from(
  Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000' + '1f15c4890000000d49444154789c63f8cfc0f01f0005000201' + 'b2e5d0d70000000049454e44ae426082', 'hex')
);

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

test('full client flow: request, accept, reply, media, reactions, profiles, restore', async () => {
  const mnemonicA = generateMnemonic();
  const alice = await newClient(seedFromMnemonic(mnemonicA), 'Alice Web');
  const bob = await newClient(randomBytes(32), 'Bob Web');
  await waitFor('alice online', () => alice.netStatus === 'online');
  await waitFor('bob online', () => bob.netStatus === 'online');

  // Alice sets an avatar and starts a conversation with Bob: a message request, text only
  await alice.setAvatar(PNG, 'image/png');
  alice.startConversation(bob.sessionId);
  assert.equal(alice.isOutgoingRequest(bob.sessionId), true);
  const photoFile = { data: PNG, contentType: 'image/png', fileName: 'red.png', width: 1, height: 1 };
  await assert.rejects(alice.sendMessage(bob.sessionId, { files: [photoFile] }), /until your Message Request is accepted/);
  const sentText = await alice.sendMessage(bob.sessionId, { body: 'Hello Bob, this is Alice 👋' });
  await waitFor('alice text sent', () => sentText.status === 'sent');

  // Bob sees a message request from Alice, with her name and avatar, and accepts it
  const req = await waitFor('request at bob', () => bob.requestList().find(c => c.id === alice.sessionId));
  await waitFor('text at bob', () => bob.getMessages(alice.sessionId).some(m => m.body === 'Hello Bob, this is Alice 👋'));
  assert.equal(bob.displayName(alice.sessionId), 'Alice Web');
  const bobMsgs = bob.getMessages(alice.sessionId);
  await waitFor('avatar at bob', () => bob.convos.get(alice.sessionId)?.avatar?.state === 'ready');
  assert.deepEqual(await bob.getAvatarBytes(alice.sessionId), PNG);
  await bob.acceptRequest(req.id);
  assert.equal(bob.isFriend(alice.sessionId), true);

  // Bob's MessageRequestResponse reaches Alice: now she can send media
  await waitFor('request accepted at alice', () => alice.isFriend(bob.sessionId));
  assert.ok(alice.getMessages(bob.sessionId).some(m => m.kind === 'request-accepted' && !m.outgoing));
  const sentPhoto = await alice.sendMessage(bob.sessionId, { body: 'a photo', files: [photoFile] });
  await waitFor('alice photo sent', () => sentPhoto.status === 'sent');
  const photoAtBob = await waitFor('photo at bob', () => bob.getMessages(alice.sessionId).find(m => m.body === 'a photo'));
  // like the official apps, media of a 1:1 chat downloads after "Click to download media" -> Yes
  assert.equal(photoAtBob.attachments[0].state, 'pending');
  bob.setAutoDownload(alice.sessionId, true);
  await waitFor('photo downloaded at bob', () => photoAtBob.attachments[0].state === 'ready');
  assert.deepEqual(await bob.getAttachmentBytes(photoAtBob.attachments[0].id), PNG);
  assert.equal(photoAtBob.attachments[0].contentType, 'image/png');

  // Bob replies (quoting Alice) and reacts
  const quoted = bobMsgs.find(m => m.body?.startsWith('Hello Bob'))!;
  const reply = await bob.sendMessage(alice.sessionId, { body: 'Hi Alice!', quote: { id: quoted.sentAt, author: quoted.author } });
  await bob.react(quoted.id, '👍');
  await waitFor('reply sent', () => reply.status === 'sent');

  const aliceConvo = await waitFor('reply at alice', () => alice.getMessages(bob.sessionId).find(m => m.body === 'Hi Alice!'));
  assert.equal(aliceConvo.quote?.id, sentText.sentAt);
  assert.equal(alice.displayName(bob.sessionId), 'Bob Web');
  await waitFor('approvedMe at alice', () => alice.convos.get(bob.sessionId)?.approvedMe);
  await waitFor('reaction at alice', () => sentText.reactions?.['👍']?.includes(bob.sessionId));

  // Alice's settings that live in the synced user configs
  alice.setNickname(bob.sessionId, 'Bobby');
  alice.setPinned(bob.sessionId, true);
  await alice.pushConfigs();
  await waitFor('configs pushed', () => !alice.needsConfigPush());

  // Sign in on a "new browser" with Alice's recovery password: history comes back from the swarm
  const restored = await newClient(seedFromMnemonic(mnemonicA), undefined, true);
  assert.equal(restored.sessionId, alice.sessionId);
  await waitFor('restore finished', () => !restored.restoring && restored.netStatus === 'online');
  // profile, picture and contact settings come from the user configs pushed by the first browser
  await waitFor('display name restored', () => restored.account.displayName === 'Alice Web');
  await waitFor('avatar restored', () => restored.account.avatar?.state === 'ready');
  assert.deepEqual(await restored.getAvatarBytes('me'), PNG);
  await waitFor('nickname restored', () => restored.convos.get(bob.sessionId)?.nickname === 'Bobby');
  assert.equal(restored.convos.get(bob.sessionId)?.priority, 1, 'pinned');
  assert.equal(restored.isFriend(bob.sessionId), true);
  const history = await waitFor('history restored', () => {
    const msgs = restored.getMessages(bob.sessionId);
    return msgs.some(m => m.body === 'Hi Alice!') && msgs.some(m => m.body === 'a photo' && m.outgoing) ? msgs : null;
  });
  const restoredPhoto = history.find(m => m.body === 'a photo')!;
  await waitFor('restored photo downloaded', () => restoredPhoto.attachments[0]?.state === 'ready');
  assert.deepEqual(await restored.getAttachmentBytes(restoredPhoto.attachments[0].id), PNG);
  assert.equal(restored.displayName(bob.sessionId), 'Bobby');
  // and a change on the new browser reaches the first one
  restored.setBlocked(bob.sessionId, true);
  await restored.pushConfigs();
  await waitFor('block synced to the first browser', () => alice.convos.get(bob.sessionId)?.blocked === true);
  console.log(
    'restored conversation:',
    history.map(m => `${m.outgoing ? 'me' : 'bob'}: ${m.body ?? ''}${m.attachments.length ? ` [${m.attachments[0].contentType}]` : ''}`).join(' | ')
  );
  void utf8;
});
