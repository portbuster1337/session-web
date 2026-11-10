import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sodiumReady, sodium } from '../../src/core/sodium';
import { fromHex, toHex, utf8, fromUtf8, randomBytes } from '../../src/core/bytes';
import { identityFromSeed } from '../../src/core/keys';
import {
  buildKeySupplement,
  buildRekey,
  decodeGroupEnvelope,
  decryptForMultipleSimple,
  encodeForGroup,
  encryptForMultipleSimple,
  incrementConfig,
  keysNewestFirst,
  makeSubaccount,
  mergeKeys,
  openGroupConfig,
  parseConfigMessage,
  parseKeysMessage,
  readGroupInfo,
  readGroupMembers,
  sealGroupConfig,
  selectConfig,
  subaccountSign,
  verifySubaccount,
  writeGroupMember,
  xedPubkey,
  diffDicts,
  KICKED_DOMAIN,
} from '../../src/core/groups';
import { SessionProtos } from '../../src/core/proto';
import { utf8 as u } from '../../src/core/bytes';

await sodiumReady();

// libsession-util tests/test_group_keys.cpp "Group Keys - swarm authentication"
const GROUP_SEED = fromHex('0123456789abcdeffedcba98765432100123456789abcdeffedcba9876543210');
const ADMIN_SEED = fromHex('0123456789abcdef0123456789abcdeffedcba9876543210fedcba9876543210');
const MEMBER_SEED = fromHex('00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff');

const groupKp = () => sodium().crypto_sign_seed_keypair(GROUP_SEED);

test('libsession vector: group / admin / member ids', () => {
  const g = groupKp();
  assert.equal(toHex(g.publicKey), 'c50cb3ae956947a8de19135b5be2685ff348afc63fc34a837aca12bc5c1f5625');
  assert.equal(identityFromSeed(ADMIN_SEED).sessionId, '05f1e8b64bbf761edf8f7b47e3a1f369985644cce0a62adb8e21604474bdd49627');
  assert.equal(identityFromSeed(MEMBER_SEED).sessionId, '05c5ba413c336f2fe1fb9a2c525f8a86a412a1db128a7841b4e0e217fa9eb7fd5e');
});

test('libsession vector: subaccount auth (make + sign) matches byte for byte', () => {
  const g = groupKp();
  const member = identityFromSeed(MEMBER_SEED);
  const auth = makeSubaccount(g.privateKey, member.sessionId);
  assert.equal(auth.length, 100);
  const r = subaccountSign(member, auth, utf8('retrieve9991693340111000'));
  assert.equal(r.subaccount, 'AwMAAIWvMR2nJXCFnK5+hNahNecWqMC39/TVVLjaR3imNug5');
  assert.equal(r.subaccount_sig, '6brvv/2jfciBAJeRKMGSepNJLullyrVVHijyVDE+8GC5Oc89UNxjNrq1kVV1P+pkUIRDOew24gSLFgLZfdl+BQ==');
  assert.equal(r.signature, 'c3PJ4g29v5RivKm8Tdg49vGU2/6kVd0yONnpz5U5zePMYptqW3iYQ0TYf2rEzv3qqkPhS5p67M5GAccHoBHGDQ==');
  assert.ok(verifySubaccount(`03${toHex(g.publicKey)}`, member, auth));
  // flipping any bit (except the ignored sign bit of k) breaks verification, like libsession's test
  for (let i = 0; i < auth.length; i++) {
    for (let b = 0; b < 8; b++) {
      if (i === 35 && b === 7) continue;
      const a2 = auth.slice();
      a2[i] ^= 1 << b;
      assert.equal(verifySubaccount(`03${toHex(g.publicKey)}`, member, a2), false, `bit ${i}/${b}`);
    }
  }
});

test('xed25519 pubkey is |Ed25519 pubkey|', () => {
  for (let i = 0; i < 20; i++) {
    const id = identityFromSeed(randomBytes(32));
    const t = id.edPk.slice();
    t[31] &= 0x7f;
    assert.equal(toHex(xedPubkey(id.xPk)), toHex(t));
  }
});

test('rekey: every member (and only members) can decrypt the new key; admin via K', () => {
  const g = groupKp();
  const members = Array.from({ length: 5 }, () => identityFromSeed(randomBytes(32)));
  const outsider = identityFromSeed(randomBytes(32));
  const { message, key } = buildRekey(g.privateKey, members.map(m => m.sessionId), 0);
  for (const m of members) {
    const p = parseKeysMessage(message, g.publicKey, 1000, { member: m });
    assert.equal(p.keys.length, 1);
    assert.deepEqual(p.keys[0].key, key);
    assert.equal(p.keys[0].generation, 0);
  }
  assert.equal(parseKeysMessage(message, g.publicKey, 1000, { member: outsider }).keys.length, 0);
  const asAdmin = parseKeysMessage(message, g.publicKey, 1000, { adminSeed: GROUP_SEED });
  assert.deepEqual(asAdmin.keys[0].key, key);
  // deterministic (same members/gen => same key), and padded to a multiple of 45 member keys
  assert.deepEqual(buildRekey(g.privateKey, members.map(m => m.sessionId).reverse(), 0).key, key);
  const tampered = message.slice();
  tampered[10] ^= 1;
  assert.throws(() => parseKeysMessage(tampered, g.publicKey, 1000, { member: members[0] }));
});

test('key supplement gives a new member all existing keys', () => {
  const g = groupKp();
  const a = identityFromSeed(randomBytes(32));
  const late = identityFromSeed(randomBytes(32));
  const k0 = buildRekey(g.privateKey, [a.sessionId], 0);
  const k1 = buildRekey(g.privateKey, [a.sessionId], 1);
  const keys = mergeKeys([], [
    { key: k0.key, generation: 0, timestamp: 10 },
    { key: k1.key, generation: 1, timestamp: 20 },
  ]);
  const supp = buildKeySupplement(g.privateKey, keys, [late.sessionId]);
  const p = parseKeysMessage(supp, g.publicKey, 30, { member: late });
  assert.equal(p.keys.length, 2);
  assert.deepEqual(keysNewestFirst(mergeKeys([], p.keys))[0], k1.key);
});

test('group message encrypt/decrypt with sender authentication', () => {
  const g = groupKp();
  const groupId = `03${toHex(g.publicKey)}`;
  const alice = identityFromSeed(randomBytes(32));
  const { key } = buildRekey(g.privateKey, [alice.sessionId], 0);
  const content = SessionProtos.Content.encode({ sigTimestamp: 123, dataMessage: { body: 'hello group' } }).finish();
  const wire = encodeForGroup(content, alice, 123, groupId, key);
  assert.equal(wire.length % 256, 0);
  const d = decodeGroupEnvelope(wire, [randomBytes(32), key], groupId);
  assert.equal(d.sender, alice.sessionId);
  assert.equal(d.envelopeTimestamp, 123);
  assert.equal(d.content.dataMessage?.body, 'hello group');
  // other group: signature includes the group pubkey
  const other = `03${toHex(sodium().crypto_sign_keypair().publicKey)}`;
  assert.throws(() => decodeGroupEnvelope(wire, [key], other));
});

test('signed group configs: increment, diffs, lagged diffs, verification, selection', () => {
  const g = groupKp();
  const key = randomBytes(32);
  const d1 = new Map([['n', utf8('Test group')]]) as Map<string, any>;
  const c1 = incrementConfig(null, d1, g.privateKey);
  const d2 = new Map(d1);
  d2.set('n', utf8('Renamed'));
  d2.set('o', utf8('a description'));
  const c2 = incrementConfig(c1, d2, g.privateKey);
  assert.equal(c2.seqno, 2);
  assert.equal(c2.lagged.length, 1);
  assert.deepEqual(c2.lagged[0].hash, c1.hash);
  assert.deepEqual([...c2.diff.keys()], ['n', 'o']);
  // round trip through encryption + verification
  const ct = sealGroupConfig(c2.serialized, key, 'groups::Info');
  const opened = openGroupConfig(ct, [randomBytes(32), key], 'groups::Info')!;
  const parsed = parseConfigMessage(opened, g.publicKey);
  assert.equal(readGroupInfo(parsed.data).name, 'Renamed');
  assert.equal(readGroupInfo(parsed.data).description, 'a description');
  // c1 is referenced by c2's lagged diffs => redundant
  assert.equal(selectConfig([parseConfigMessage(c1.serialized, g.publicKey), parsed])!.seqno, 2);
  // signature by anyone else is rejected
  const bad = incrementConfig(c1, d2, sodium().crypto_sign_keypair().privateKey);
  assert.throws(() => parseConfigMessage(bad.serialized, g.publicKey));
  assert.equal(diffDicts(d2, d2), null);
});

test('members config read/write', () => {
  const data = new Map() as Map<string, any>;
  const a = identityFromSeed(randomBytes(32));
  const b = identityFromSeed(randomBytes(32));
  writeGroupMember(data, { sessionId: a.sessionId, name: 'Alice', admin: true, inviteStatus: 0, promotionStatus: 0, removedStatus: 0, supplement: false, profileUpdatedSeconds: 5 });
  writeGroupMember(data, { sessionId: b.sessionId, name: 'Bob', admin: false, inviteStatus: 1, promotionStatus: 0, removedStatus: 0, supplement: false, profileUpdatedSeconds: 0 });
  const ms = readGroupMembers(data);
  assert.equal(ms.length, 2);
  const bob = ms.find(m => m.sessionId === b.sessionId)!;
  assert.equal(bob.name, 'Bob');
  assert.equal(bob.inviteStatus, 1);
  assert.equal(ms.find(m => m.sessionId === a.sessionId)!.admin, true);
});

test('kicked notification (multi-encrypt simple)', () => {
  const g = groupKp();
  const kicked = identityFromSeed(randomBytes(32));
  const other = identityFromSeed(randomBytes(32));
  const msg = new Uint8Array([...kicked.xPk, ...u('3')]);
  const enc = encryptForMultipleSimple([msg], [kicked.xPk], g.privateKey, KICKED_DOMAIN);
  assert.deepEqual(decryptForMultipleSimple(enc, kicked, g.publicKey, KICKED_DOMAIN), msg);
  assert.equal(decryptForMultipleSimple(enc, other, g.publicKey, KICKED_DOMAIN), null);
  assert.equal(fromUtf8(msg.subarray(32)), '3');
});
