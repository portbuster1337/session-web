import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sodiumReady, sodium } from '../../src/core/sodium';
import { fromHex, toHex, utf8, fromUtf8, toBase64, fromBase64 } from '../../src/core/bytes';
import { identityFromSeed } from '../../src/core/keys';
import { generateMnemonic, mnDecode, mnEncode, seedFromMnemonic } from '../../src/core/mnemonic';
import {
  decode1o1,
  decryptIncoming,
  encodeFor1o1,
  encryptForRecipient,
  padMessage,
  unpadMessage,
} from '../../src/core/protocol';
import { SessionProtos, WebSocketProtos, num } from '../../src/core/proto';

await sodiumReady();

// Vectors from libsession-util tests/test_session_encrypt.cpp
const SEED1 = '0123456789abcdef0123456789abcdef00000000000000000000000000000000';
const SEED2 = '00112233445566778899aabbccddeeff00000000000000000000000000000000';

test('identity derivation matches libsession vectors', () => {
  const a = identityFromSeed(fromHex(SEED1));
  assert.equal(toHex(a.edPk), '4cb76fdc6d32278e3f83dbf608360ecc6b65727934b85d2fb86862ff98c46ab7');
  assert.equal(a.sessionId, '05d2ad010eeb72d72e561d9de7bd7b6989af77dcabffa03a5111a6c859ae5c3a72');
  const b = identityFromSeed(fromHex(SEED2));
  assert.equal(toHex(b.edPk), '5ea34e72bb044654a6a23675690ef5ffaaf1656b02f93fb76655f9cbdbe89876');
  assert.equal(b.sessionId, '05aa654f00fc39fc69fd0db829410ca38177d7732a8d2f0934ab3872ac56d5aa74');
});

test('mnemonic round trip and seed padding', () => {
  for (let i = 0; i < 50; i++) {
    const m = generateMnemonic();
    assert.equal(m.split(' ').length, 13);
    const hex = mnDecode(m);
    assert.equal(hex.length, 32);
    assert.equal(mnEncode(hex), m);
    const seed = seedFromMnemonic(m);
    assert.equal(seed.length, 32);
    assert.equal(toHex(seed), hex + '0'.repeat(32));
  }
});

test('mnemonic of the libsession test seed decodes back to the same Account ID', () => {
  // SEED1 has 16 meaningful bytes + 16 zero bytes, exactly like a Session recovery password seed
  const phrase = mnEncode(SEED1.slice(0, 32));
  const id = identityFromSeed(seedFromMnemonic(phrase));
  assert.equal(id.sessionId, '05d2ad010eeb72d72e561d9de7bd7b6989af77dcabffa03a5111a6c859ae5c3a72');
  // only the first 3 letters of each word matter, case/whitespace are ignored
  const sloppy = phrase
    .split(' ')
    .map(w => w.slice(0, 3).toUpperCase())
    .join('   ');
  assert.equal(identityFromSeed(seedFromMnemonic(sloppy)).sessionId, id.sessionId);
});

test('mnemonic rejects bad checksum / words', () => {
  const m = generateMnemonic().split(' ');
  const wrong = [...m.slice(0, 12), m[12] === 'abbey' ? 'acumen' : 'abbey'].join(' ');
  // a wrong checksum word must be detected (unless by chance it shares the 3-letter prefix)
  if (wrong.split(' ')[12].slice(0, 3) !== m[12].slice(0, 3)) {
    assert.throws(() => mnDecode(wrong));
  }
  assert.throws(() => mnDecode(m.slice(0, 11).join(' ')));
  assert.throws(() => mnDecode([...m.slice(0, 12), 'zzzzzz'].join(' ')));
});

test('padding is 160-byte aligned with 0x80 terminator (libsession pad_message)', () => {
  for (const len of [0, 1, 158, 159, 160, 161, 500]) {
    const data = new Uint8Array(len).fill(7);
    const p = padMessage(data);
    assert.equal(p.length % 160, 0);
    assert.equal(p[len], 0x80);
    assert.deepEqual(unpadMessage(p), data);
  }
});

test('encrypt_for_recipient / decrypt_incoming round trip and tamper detection', () => {
  const a = identityFromSeed(fromHex(SEED1));
  const b = identityFromSeed(fromHex(SEED2));
  const enc = encryptForRecipient(a.edSk, b.xPk, utf8('hello'));
  assert.throws(() => decryptIncoming(a.xPk, a.xSk, enc));
  const { plaintext, senderEdPk } = decryptIncoming(b.xPk, b.xSk, enc);
  assert.equal(fromUtf8(plaintext), 'hello');
  assert.equal(toHex(senderEdPk), toHex(a.edPk));
  const broken = enc.slice();
  broken[2] ^= 0x02;
  assert.throws(() => decryptIncoming(b.xPk, b.xSk, broken));
});

test('encodeFor1o1 produces WebSocketMessage(Envelope{SESSION_MESSAGE}) that decode1o1 opens', () => {
  const a = identityFromSeed(fromHex(SEED1));
  const b = identityFromSeed(fromHex(SEED2));
  const ts = 1730000000123;
  const content = SessionProtos.Content.encode({
    sigTimestamp: ts,
    dataMessage: { body: 'hi there 👋' },
  }).finish();
  const wire = encodeFor1o1(content, a, ts, b.sessionId);

  const ws = WebSocketProtos.WebSocketMessage.decode(wire);
  assert.equal(ws.type, WebSocketProtos.WebSocketMessage.Type.REQUEST);
  const env = SessionProtos.Envelope.decode(ws.request!.body!);
  assert.equal(env.type, SessionProtos.Envelope.Type.SESSION_MESSAGE);
  assert.equal(num(env.timestamp), ts);
  assert.equal(env.sourceDevice, 1);
  assert.equal(env.proSig!.length, 64);

  const d = decode1o1(wire, b);
  assert.equal(d.senderSessionId, a.sessionId);
  assert.equal(d.envelopeTimestamp, ts);
  assert.equal(num(d.content.sigTimestamp), ts);
  assert.equal(d.content.dataMessage!.body, 'hi there 👋');
  assert.throws(() => decode1o1(wire, a));
});

test('base64 helpers', () => {
  for (let i = 0; i < 40; i++) {
    const b = sodium().randombytes_buf(i);
    assert.deepEqual(fromBase64(toBase64(b)), b);
    assert.equal(toBase64(b), Buffer.from(b).toString('base64'));
  }
});
