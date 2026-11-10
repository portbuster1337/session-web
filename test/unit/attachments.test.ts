import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sodiumReady, sodium } from '../../src/core/sodium';
import { fromHex, utf8 } from '../../src/core/bytes';
import {
  AttachmentDomain,
  attachmentDecrypt,
  attachmentEncrypt,
  decryptedMaxSize,
  encryptedSize,
  legacyDecryptAttachment,
  unpadToSize,
} from '../../src/core/attachments';

await sodiumReady();

const SEED = fromHex('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef');

function makeData(len: number) {
  const v = new Uint8Array(len);
  for (let i = 0; i < len; i++) v[i] = (i * 7) % 256;
  return v;
}

// expected sizes from libsession-util tests/test_attachment_encrypt.cpp
const SIZES: Array<[number, number]> = [
  [0, 4096],
  [1, 4096],
  [2, 4096],
  [10, 4096],
  [100, 4096],
  [1000, 4096],
  [2000, 4096],
  [4000, 4096],
  [4053, 4096],
  [4054, 8192],
  [8149, 8192],
  [8150, 12288],
  [33333, 36864],
  [261982, 262144],
  [261983, 270336],
  [523990, 524288],
  [523991, 540672],
  [6543210, 6553600],
  [10218286, 10223616],
];

test('attachment encrypted sizes match libsession', () => {
  for (const [n, expected] of SIZES) assert.equal(encryptedSize(n), expected, `size ${n}`);
  assert.equal(encryptedSize(60000), 61440);
  assert.equal(encryptedSize(10000000), 10223616);
});

test('attachment encryption is deterministic, decryptable, and matches sizes', () => {
  for (const [n, expected] of SIZES.filter(([n]) => n < 600000)) {
    const data = makeData(n);
    const a = attachmentEncrypt(SEED, data, AttachmentDomain.ATTACHMENT);
    const b = attachmentEncrypt(SEED, data, AttachmentDomain.ATTACHMENT);
    assert.equal(a.encrypted.length, expected);
    assert.deepEqual(a.encrypted, b.encrypted);
    assert.deepEqual(a.key, b.key);
    assert.equal(a.encrypted[0], 0x53);
    const dec = attachmentDecrypt(a.encrypted, a.key);
    assert.deepEqual(dec, data, `round trip ${n}`);
    assert.ok((decryptedMaxSize(a.encrypted.length) ?? 0) >= n);
  }
});

test('large attachment (6.5MB) round trips', () => {
  const data = makeData(6543210);
  const a = attachmentEncrypt(SEED, data, AttachmentDomain.ATTACHMENT);
  assert.equal(a.encrypted.length, 6553600);
  assert.deepEqual(attachmentDecrypt(a.encrypted, a.key), data);
});

test('key/domain separation and tamper detection', () => {
  const data = makeData(1000);
  const a = attachmentEncrypt(SEED, data, AttachmentDomain.ATTACHMENT);
  const p = attachmentEncrypt(SEED, data, AttachmentDomain.PROFILE_PIC);
  assert.notDeepEqual(a.key, p.key);
  assert.throws(() => attachmentDecrypt(a.encrypted, p.key));
  const other = attachmentEncrypt(fromHex('1123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'), data, 0);
  assert.notDeepEqual(other.key, a.key);
  const t = a.encrypted.slice();
  t[100] ^= 1;
  assert.throws(() => attachmentDecrypt(t, a.key));
});

test('our secretstream push is accepted by libsodium pull (random header path)', () => {
  // decrypt our output chunk by chunk with libsodium's reference pull implementation
  const s = sodium();
  const data = makeData(100000);
  const { encrypted, key } = attachmentEncrypt(SEED, data, 0);
  const st = s.crypto_secretstream_xchacha20poly1305_init_pull(encrypted.subarray(1, 25), key);
  let pos = 25;
  let total = 0;
  for (;;) {
    const len = Math.min(encrypted.length - pos, 32768 + 17);
    const r = s.crypto_secretstream_xchacha20poly1305_pull(st, encrypted.subarray(pos, pos + len), null);
    assert.ok(r, 'libsodium pull failed');
    total += (r as { message: Uint8Array }).message.length;
    pos += len;
    if ((r as { tag: number }).tag === s.crypto_secretstream_xchacha20poly1305_TAG_FINAL) break;
  }
  assert.equal(pos, encrypted.length);
  assert.ok(total >= data.length);
});

// Vectors from session-desktop ts/test/session/unit/crypto/LegacyAttachmentDecrypt_test.ts
const hexToBytes = (hex: string) => fromHex(hex);
test('legacy AES-CBC/HMAC attachment vector decrypts', async () => {
  const key = hexToBytes('11'.repeat(32) + '22'.repeat(32));
  const ciphertext = hexToBytes(
    '333333333333333333333333333333330ee1ed4f89c70232caed52b8765365ff' +
      'e904557d3c61038c97bdb5bee3189fc6f53aac97422dc92d8693c0a72b3aa362' +
      '01d1bd3a6dd6164a09154ae87aa95888066a80449e211fc64a69c04b0f9ddce0' +
      '2f144fbea3a731ded616d0436b2fd6ec908f89ebf85d15bad69bdaa66827f0b3' +
      '484b7425d383f7136e3c911881731c043863f49f5ada6f85f8fa456efd08a2db' +
      '8c7b510cb04a225035db36e21660f5274939dc09639ffd30cc36ac9fc8776761' +
      '5a93ab017c028a8bdf2dd7ef48c245b846c7cd4942866d77b056a2a59924d426' +
      '4d1e1d23b8c5ed598f23ada8a905c5579383581203db2c5f60c434551992162f' +
      'b9f36105a91515c5472105c64f3c111a16c745bbca3e810460319b3124c430ca' +
      '3d87f4fd9400502cd62d7e782ee5eebf4656f4acd84a9ae964e0f40804dea71d' +
      '675eb620a2659094b52a3bdf9b36c8ac66ffcbbb129749e5394eabf4b8708249' +
      '12cf7966797621b0ca073baf66d500d5589649b89d5298855471178c724907d2' +
      '5e5812ea7cbf4d9fdf19319eeba03b491cf2857a388ef861ea11e83876d43751' +
      'fbbc80aaf205e5d937e9dcc046f9aaf3ee56b6a627a5a474e1ac5cde5a12e52a' +
      'fd23fcdadeb591aa06f374bd84edf8a5d61151df711ed8fbded86f0b23c28ef4' +
      '414b99d422c4bf95f30f1f18b274c42d9e61a48f63a754d100c7bf64fc88f469' +
      '407560f167919c9d5f10d5a343dff87e753ab281e57073fce95481d2b8c4da0e' +
      '5f0d13c67d802c1733c232e3d520f38a4f9d5a43c6ce60843288322b883d7d24' +
      '796efd75c676cb02a5b6148ea737534d'
  );
  const digest = hexToBytes('ee65e6417b452d017a4d8e2ce984883c1f7dc8d920d7551f0e2d2af7606bd9a9');
  const dec = await legacyDecryptAttachment(ciphertext, key, digest);
  assert.equal(dec.length, 541);
  const plain = 'legacy attachment payload';
  assert.equal(new TextDecoder().decode(unpadToSize(dec, plain.length)), plain);
  const tampered = ciphertext.slice();
  tampered[20] += 1;
  await assert.rejects(legacyDecryptAttachment(tampered, key, digest));
  await assert.rejects(legacyDecryptAttachment(ciphertext, key, new Uint8Array(32)));
  assert.equal(utf8('x').length, 1);
});
