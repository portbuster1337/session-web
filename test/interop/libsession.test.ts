// Cross-checks the web client's protocol code against the official libsession-util (C++), built from
// the libsession_util_nodejs v0.7.5 sources (what Session Desktop 1.18.3 ships). Requires the oracle
// binary (see test/oracle/build.sh); skipped if it is missing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sodiumReady, sodium } from '../../src/core/sodium';
import { fromHex, toBase64, toHex, utf8, fromUtf8, randomBytes } from '../../src/core/bytes';
import { blind15Id, blind15IdsOf, blind15Sign, decryptFromBlindedRecipient, encryptForBlindedRecipient } from '../../src/core/blinding';
import { canonicalRoom, decodeCommunityInbox, decodeCommunityMessage, encodeCommunityInbox, encodeCommunityMessage, parseCommunityUrl } from '../../src/core/sogs';
import { padMessage } from '../../src/core/protocol';
import { identityFromSeed } from '../../src/core/keys';
import { AttachmentDomain, attachmentDecrypt, attachmentEncrypt } from '../../src/core/attachments';
import { decode1o1, encodeFor1o1 } from '../../src/core/protocol';
import { SessionProtos } from '../../src/core/proto';
import {
  buildRekey,
  decryptGroupMessage,
  encodeForGroup,
  encryptForGroup,
  incrementConfig,
  makeSubaccount,
  openGroupConfig,
  parseConfigMessage,
  parseKeysMessage,
  readGroupInfo,
  readGroupMembers,
  sealGroupConfig,
  setInfoField,
  verifySubaccount,
  writeGroupMember,
} from '../../src/core/groups';
import { parseConfigMessages, readContacts, readUserProfile } from '../../src/core/config';

const ORACLE = process.env.SESSION_ORACLE || '/tmp/opencode/oracle';
const have = existsSync(ORACLE);

await sodiumReady();

const tmp = mkdtempSync(join(tmpdir(), 'oracle-'));
let fileNo = 0;
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));

function oracle(...rawArgs: Array<string>): Record<string, string> {
  // large hex values go through files (argv is limited in size)
  const args = rawArgs.map(a => {
    if (a.length < 4096) return a;
    const f = join(tmp, `arg${fileNo++}`);
    writeFileSync(f, a);
    return `@${f}`;
  });
  const out = execFileSync(ORACLE, args, { maxBuffer: 256 * 1024 * 1024 }).toString();
  const r: Record<string, string> = {};
  const multi: Record<string, Array<string>> = {};
  for (const line of out.split('\n')) {
    const i = line.indexOf('=');
    if (i < 0) continue;
    const k = line.slice(0, i);
    const v = line.slice(i + 1);
    if (k in r) (multi[k] ??= [r[k]]).push(v);
    r[k] = v;
  }
  for (const [k, v] of Object.entries(multi)) r[k] = v.join('\n');
  if (r.error) throw new Error(`oracle error: ${r.error}`);
  return r;
}

/** the same, with every value of a repeated key */
function oracleMulti(...args: Array<string>): Record<string, Array<string>> {
  return Object.fromEntries(Object.entries(oracle(...args)).map(([k, v]) => [k, v.split('\n')]));
}

test('attachments: byte-identical deterministic encryption vs libsession, both directions', { skip: !have }, () => {
  const seed = randomBytes(32);
  for (const n of [0, 1, 100, 4054, 33333, 100000, 300000]) {
    const data = randomBytes(n);
    for (const domain of [AttachmentDomain.ATTACHMENT, AttachmentDomain.PROFILE_PIC]) {
      const ours = attachmentEncrypt(seed, data, domain);
      const theirs = oracle('attenc', toHex(seed), String(domain), toHex(data));
      assert.equal(toHex(ours.key), theirs.key, `key n=${n}`);
      assert.equal(toHex(ours.encrypted), theirs.enc, `ciphertext n=${n}`);
      assert.equal(oracle('attdec', toHex(ours.key), toHex(ours.encrypted)).data, toHex(data));
      assert.equal(toHex(attachmentDecrypt(fromHex(theirs.enc), fromHex(theirs.key))), toHex(data));
    }
  }
});

test('1o1 envelopes: web encode -> libsession decode_envelope, and libsession encode_for_1o1 -> web decode', { skip: !have }, () => {
  const aSeed = randomBytes(32);
  const bSeed = randomBytes(32);
  const a = identityFromSeed(aSeed);
  const b = identityFromSeed(bSeed);
  const ts = Date.now();
  const content = SessionProtos.Content.encode({ sigTimestamp: ts, dataMessage: { body: 'web -> libsession ✓', profile: { displayName: 'Web' } } }).finish();
  const ours = encodeFor1o1(content, a, ts, b.sessionId);
  const dec = oracle('decode1o1', toHex(bSeed), toHex(ours));
  assert.equal(dec.sender, a.sessionId);
  assert.equal(Number(dec.ts), ts);
  assert.equal(dec.content, toHex(content));

  const content2 = SessionProtos.Content.encode({ sigTimestamp: ts + 1, dataMessage: { body: 'libsession -> web ✓' } }).finish();
  const theirs = oracle('encode1o1', toHex(bSeed), a.sessionId, String(ts + 1), toHex(content2));
  const d = decode1o1(fromHex(theirs.payload), a);
  assert.equal(d.senderSessionId, b.sessionId);
  assert.equal(d.envelopeTimestamp, ts + 1);
  assert.equal(d.content.dataMessage?.body, 'libsession -> web ✓');
});

test('groups: a group created by libsession (admin) is fully readable by the web client (member)', { skip: !have }, () => {
  const gSeed = randomBytes(32);
  const gKp = sodium().crypto_sign_seed_keypair(gSeed);
  const groupId = `03${toHex(gKp.publicKey)}`;
  const adminSeed = randomBytes(32);
  const admin = identityFromSeed(adminSeed);
  const meSeed = randomBytes(32);
  const me = identityFromSeed(meSeed);
  const other = identityFromSeed(randomBytes(32));
  const r = oracle('group_admin_create', toHex(gSeed), toHex(adminSeed), 'Oracle Group', me.sessionId, other.sessionId);

  const parsed = parseKeysMessage(fromHex(r.keys), gKp.publicKey, Date.now(), { member: me });
  assert.equal(parsed.keys.length, 1);
  assert.equal(toHex(parsed.keys[0].key), r.enckey);
  const keys = [parsed.keys[0].key];
  const info = parseConfigMessage(openGroupConfig(fromHex(r.info), keys, 'groups::Info')!, gKp.publicKey);
  assert.equal(readGroupInfo(info.data).name, 'Oracle Group');
  assert.equal(readGroupInfo(info.data).description, 'made by libsession');
  const members = readGroupMembers(parseConfigMessage(openGroupConfig(fromHex(r.members), keys, 'groups::Members')!, gKp.publicKey).data);
  assert.equal(members.length, 3);
  assert.ok(members.find(m => m.sessionId === admin.sessionId && m.admin && m.name === 'Oracle Admin'));
  assert.ok(members.find(m => m.sessionId === me.sessionId && !m.admin && m.inviteStatus === 1));
  const msg = decryptGroupMessage(keys, gKp.publicKey, fromHex(r.msg));
  assert.equal(msg.sessionId, admin.sessionId);
  assert.equal(fromUtf8(msg.plaintext), 'hello from libsession');
  // the subaccount auth issued by libsession verifies for us (and not for someone else)
  const auth = fromHex(r[`auth_${me.sessionId}`]);
  assert.ok(verifySubaccount(groupId, me, auth));
  assert.equal(verifySubaccount(groupId, other, auth), false);
});

test('groups: a group created by the web client (admin) is accepted by libsession (member)', { skip: !have }, () => {
  const gKp = sodium().crypto_sign_keypair();
  const groupId = `03${toHex(gKp.publicKey)}`;
  const me = identityFromSeed(randomBytes(32));
  const memberSeed = randomBytes(32);
  const member = identityFromSeed(memberSeed);
  const allMembers = [me.sessionId, member.sessionId];

  const { message: keysMsg, key } = buildRekey(gKp.privateKey, allMembers, 0);
  const infoData = new Map();
  setInfoField(infoData, 'n', 'Web Group');
  setInfoField(infoData, 'o', 'made by the web client');
  setInfoField(infoData, 'c', Math.floor(Date.now() / 1000));
  const info1 = incrementConfig(null, infoData, gKp.privateKey);
  // a second revision, to exercise lagged diffs as libsession would see them
  const infoData2 = new Map(infoData);
  setInfoField(infoData2, 'n', 'Web Group (renamed)');
  const info2 = incrementConfig(info1, infoData2, gKp.privateKey);
  const memData = new Map();
  writeGroupMember(memData, { sessionId: me.sessionId, name: 'Web Admin', admin: true, inviteStatus: 0, promotionStatus: 0, removedStatus: 0, supplement: false, profileUpdatedSeconds: 1 });
  writeGroupMember(memData, { sessionId: member.sessionId, name: 'Invitee', admin: false, inviteStatus: 1, promotionStatus: 0, removedStatus: 0, supplement: false, profileUpdatedSeconds: 0 });
  const mem1 = incrementConfig(null, memData, gKp.privateKey);
  const content = SessionProtos.Content.encode({ sigTimestamp: 5, dataMessage: { body: 'hi from web admin' } }).finish();
  const raw = encryptForGroup(me.edSk, gKp.publicKey, key, content);
  const env = encodeForGroup(content, me, 5, groupId, key);

  const r = oracle(
    'group_member_load',
    toHex(memberSeed),
    toHex(gKp.publicKey),
    toHex(keysMsg),
    toHex(sealGroupConfig(info2.serialized, key, 'groups::Info')),
    toHex(sealGroupConfig(mem1.serialized, key, 'groups::Members')),
    toHex(raw),
    toHex(env)
  );
  assert.equal(r.got_key, '1');
  assert.equal(r.info_accepted, '1');
  assert.equal(r.members_accepted, '1');
  assert.equal(r.name, 'Web Group (renamed)');
  assert.equal(r.description, 'made by the web client');
  const ms = r.member.split('\n');
  assert.ok(ms.includes(`${me.sessionId}:Web Admin:1:0`), ms.join(','));
  assert.ok(ms.includes(`${member.sessionId}:Invitee:0:1`), ms.join(','));
  const senders = r.msg_sender.split('\n');
  const plains = r.msg_plain.split('\n');
  assert.deepEqual(senders, [me.sessionId, me.sessionId]);
  assert.equal(plains[0], toHex(content));
  // the second message is a full group Envelope; libsession hands back the envelope bytes
  assert.equal(SessionProtos.Content.decode(SessionProtos.Envelope.decode(fromHex(plains[1])).content!).dataMessage?.body, 'hi from web admin');

  // subaccount issued by the web admin verifies in libsession
  assert.equal(oracle('verify_subaccount', groupId, toHex(memberSeed), toHex(makeSubaccount(gKp.privateKey, member.sessionId))).valid, '1');
});

test('user configs pushed by libsession (profile, contacts) are read by the web client', { skip: !have }, () => {
  const seed = randomBytes(32);
  const us = identityFromSeed(seed);
  const friend = identityFromSeed(randomBytes(32));
  const r = oracle('user_configs', toHex(seed), 'Restored Name', friend.sessionId, 'Friend Name');
  const profile = parseConfigMessages([{ hash: 'h1', data: fromHex(r.profile) }], us, 2)!;
  const p = readUserProfile(profile);
  assert.equal(p.name, 'Restored Name');
  assert.equal(p.avatarUrl, 'http://filev2.getsession.org/file/abcdef#d');
  assert.equal(toHex(p.avatarKey!), '42'.repeat(32));
  const contacts = readContacts(parseConfigMessages([{ hash: 'h2', data: fromHex(r.contacts) }], us, 3)!);
  assert.equal(contacts.length, 1);
  assert.equal(contacts[0].sessionId, friend.sessionId);
  assert.equal(contacts[0].name, 'Friend Name');
  assert.equal(contacts[0].nickname, 'nick');
  assert.ok(contacts[0].approved && contacts[0].approvedMe);
  void utf8;
});

// ----------------------------------------------------------------------------------- communities

test('communities: blinded IDs, blinded signatures and the two IDs an Account ID can have (blind15)', { skip: !have }, () => {
  for (let i = 0; i < 25; i++) {
    const seed = randomBytes(32);
    const server = randomBytes(32);
    const msg = randomBytes((i * 53) % 400);
    const id = identityFromSeed(seed);
    const lib = oracleMulti('blind15', toHex(seed), toHex(server), toHex(msg));
    assert.equal(blind15Id(id.edSk, server), lib.id[0]);
    assert.equal(toHex(blind15Sign(id.edSk, server, msg)), lib.sig[0], 'byte-identical signatures');
    assert.deepEqual(blind15IdsOf(id.sessionId, server), lib.from_sid);
    assert.ok(sodium().crypto_sign_verify_detached(fromHex(lib.sig[0]), msg, fromHex(lib.id[0].slice(2))));
  }
});

test('communities: posted payloads (encode_for_community, decode_for_community, with Envelopes too)', { skip: !have }, () => {
  for (let i = 0; i < 20; i++) {
    const content = SessionProtos.Content.encode({
      sigTimestamp: Date.now() + i,
      dataMessage: { body: 'x'.repeat((i * 37) % 500), profile: { displayName: `n${i}` } },
    }).finish();
    const lib = oracle('community_encode', toHex(content));
    assert.equal(toHex(encodeCommunityMessage(content)), lib.payload, 'padded the same');
    const dec = oracle('community_decode', lib.payload);
    const ours = decodeCommunityMessage(fromHex(lib.payload));
    assert.equal(dec.envelope, '0');
    assert.equal(ours.envelope, false);
    assert.equal(toHex(ours.contentBytes), dec.content);
    // what communities are moving to: an Envelope around the padded Content
    const env = SessionProtos.Envelope.encode({ type: SessionProtos.Envelope.Type.SESSION_MESSAGE, timestamp: Date.now(), content: encodeCommunityMessage(content) }).finish();
    const dec2 = oracle('community_decode', toHex(env));
    const ours2 = decodeCommunityMessage(env);
    assert.equal(dec2.envelope, '1');
    assert.equal(ours2.envelope, true);
    assert.equal(toHex(ours2.contentBytes), dec2.content);
    // unpadded (some clients do not pad)
    const ours3 = decodeCommunityMessage(content);
    assert.equal(toHex(ours3.contentBytes), oracle('community_decode', toHex(content)).content);
  }
});

test('communities: URLs read like libsession (parse_partial_url, canonical base URL and room)', { skip: !have }, () => {
  const pk = toHex(randomBytes(32));
  const pkB64 = toBase64(fromHex(pk));
  const cases = [
    `https://open.getsession.org/session-updates?public_key=${pk}`,
    `HTTPS://Open.GetSession.org/Session-Updates?public_key=${pk.toUpperCase()}`,
    `http://116.203.70.33/main?public_key=${pk}`,
    `https://example.org:443/r/room_1?public_key=${pk}`,
    `http://example.org:80/room?public_key=${pkB64}`,
    `http://example.org:8080/room?public_key=${pkB64.replace(/=$/, '')}`,
    `https://sub.example.co.uk:8443/r/a-b_c?public_key=${pk}`,
    `https://example.org/room/extra?public_key=${pk}`,
    `https://exa_mple.org/room?public_key=${pk}`,
    `https://localhost/room?public_key=${pk}`,
    `ftp://example.org/room?public_key=${pk}`,
    `https://example.org/room?public_key=${pk.slice(2)}`,
    `https://example.org:99999/room?public_key=${pk}`,
  ];
  for (const url of cases) {
    let lib: Record<string, string> | null = null;
    try {
      lib = oracle('community_url', url);
    } catch {
      lib = null;
    }
    let ours: ReturnType<typeof parseCommunityUrl> | null = null;
    try {
      ours = parseCommunityUrl(url);
    } catch {
      ours = null;
    }
    if (!lib || !lib.pubkey) {
      assert.equal(ours, null, `${url}: rejected by both`);
      continue;
    }
    // (libsession's parser leaves the room unchecked, the rules of community::set_room do)
    let room: string | null = lib.room;
    try {
      canonicalRoom(room);
    } catch {
      room = null;
    }
    if (room === null) {
      assert.equal(ours, null, `${url}: rejected (room)`);
      continue;
    }
    assert.ok(ours, url);
    assert.deepEqual({ base: ours!.base, room: ours!.room, pubkey: ours!.pubkey }, { base: lib.base, room: lib.room, pubkey: lib.pubkey }, url);
  }
});

test('communities: messages to blinded IDs (inbox and outbox), both ways, and the sender found from them', { skip: !have }, () => {
  for (let i = 0; i < 12; i++) {
    const server = randomBytes(32);
    const aliceSeed = randomBytes(32);
    const bobSeed = randomBytes(32);
    const alice = identityFromSeed(aliceSeed);
    const bob = identityFromSeed(bobSeed);
    const a15 = blind15Id(alice.edSk, server);
    const b15 = blind15Id(bob.edSk, server);
    const msg = randomBytes(1 + ((i * 97) % 600));
    // ours -> libsession: bob reads it in his inbox, alice in her outbox
    const ours = encryptForBlindedRecipient(alice.edSk, server, fromHex(b15), msg);
    const atBob = oracle('blinded_decrypt', toHex(bobSeed), toHex(server), a15, b15, toHex(ours));
    assert.equal(atBob.plain, toHex(msg));
    assert.equal(atBob.sender, alice.sessionId, 'the sender is revealed');
    const atAlice = oracle('blinded_decrypt', toHex(aliceSeed), toHex(server), a15, b15, toHex(ours));
    assert.equal(atAlice.plain, toHex(msg));
    assert.equal(atAlice.sender, alice.sessionId);
    // libsession -> ours
    const theirs = fromHex(oracle('blinded_encrypt', toHex(bobSeed), toHex(server), a15, toHex(msg)).ciphertext);
    const inbox = decryptFromBlindedRecipient(alice.edSk, server, fromHex(b15), fromHex(a15), theirs);
    assert.equal(toHex(inbox.plaintext), toHex(msg));
    assert.equal(inbox.senderSessionId, bob.sessionId);
    const outbox = decryptFromBlindedRecipient(bob.edSk, server, fromHex(b15), fromHex(a15), theirs);
    assert.equal(outbox.senderSessionId, bob.sessionId);
    // tampered, or claimed by someone else: refused by both
    const bad = ours.slice();
    bad[5] ^= 1;
    assert.throws(() => decryptFromBlindedRecipient(bob.edSk, server, fromHex(a15), fromHex(b15), bad));
    assert.throws(() => oracle('blinded_decrypt', toHex(bobSeed), toHex(server), a15, b15, toHex(bad)));
    const carol = identityFromSeed(randomBytes(32));
    const c15 = blind15Id(carol.edSk, server);
    assert.throws(() => decryptFromBlindedRecipient(bob.edSk, server, fromHex(c15), fromHex(b15), ours), /does not match|Decryption failed/);
  }
});

test('communities: inbox payloads (encode_for_community_inbox), both ways', { skip: !have }, () => {
  for (let i = 0; i < 8; i++) {
    const server = randomBytes(32);
    const aliceSeed = randomBytes(32);
    const bobSeed = randomBytes(32);
    const alice = identityFromSeed(aliceSeed);
    const bob = identityFromSeed(bobSeed);
    const a15 = blind15Id(alice.edSk, server);
    const b15 = blind15Id(bob.edSk, server);
    const content = SessionProtos.Content.encode({ sigTimestamp: Date.now(), dataMessage: { body: `hello ${i} ${'x'.repeat(i * 50)}` } }).finish();
    const lib = fromHex(oracle('community_inbox_encode', toHex(aliceSeed), b15, toHex(server), toHex(content)).payload);
    const got = decodeCommunityInbox(bob, toHex(server), a15, b15, lib);
    assert.equal(toHex(got.contentBytes), toHex(content));
    assert.equal(got.senderSessionId, alice.sessionId);
    const ours = encodeCommunityInbox(alice, toHex(server), b15, content);
    const dec = oracle('blinded_decrypt', toHex(bobSeed), toHex(server), a15, b15, toHex(ours));
    assert.equal(dec.plain, toHex(padMessage(content)), 'padded like libsession');
  }
});
