// Session protocol (1:1 and "sync" messages), ported from libsession-util:
//   src/session_encrypt.cpp   encrypt_for_recipient / decrypt_incoming
//   src/session_protocol.cpp  encode_for_1o1 / decode_envelope / pad_message / unpad_message
import { bytesEqual, concat, fromHex, toHex } from './bytes';
import { Identity, sessionIdToX25519 } from './keys';
import { SessionProtos, WebSocketProtos, num } from './proto';
import { sodium } from './sodium';

/** 1o1 and community Content is padded to a multiple of this before encryption. */
export const MSG_PADDING = 160;
const PADDING_TERMINATOR = 0x80;

export function padMessage(payload: Uint8Array): Uint8Array {
  let padded = payload.length + 1;
  const extra = MSG_PADDING - (padded % MSG_PADDING);
  padded += extra;
  const out = new Uint8Array(padded);
  out.set(payload);
  out[payload.length] = PADDING_TERMINATOR;
  return out;
}

export function unpadMessage(payload: Uint8Array): Uint8Array {
  let size = payload.length;
  while (size) {
    const ch = payload[size - 1];
    if (ch !== 0 && ch !== PADDING_TERMINATOR) break; // not padded
    size--;
    if (ch === PADDING_TERMINATOR) break;
  }
  return payload.subarray(0, size);
}

/**
 * M || A || sig(M || A || Y), sealed to Y.  A = sender Ed25519 pubkey, Y = recipient X25519 pubkey.
 */
export function encryptForRecipient(
  edSk: Uint8Array,
  recipientX25519: Uint8Array,
  message: Uint8Array
): Uint8Array {
  const s = sodium();
  if (edSk.length !== 64) throw new Error('expected 64 byte ed25519 secret key');
  if (recipientX25519.length !== 32) throw new Error('expected 32 byte recipient key');
  const edPk = edSk.subarray(32);
  const toSign = concat(message, edPk, recipientX25519);
  const sig = s.crypto_sign_detached(toSign, edSk);
  const signed = concat(message, edPk, sig);
  return s.crypto_box_seal(signed, recipientX25519);
}

const BOX_HASHKEY = new TextEncoder().encode('SessionBoxEphemeralHashKey');

/**
 * libsession encrypt_for_recipient_deterministic: like encryptForRecipient, but the ephemeral key
 * is derived from (our seed, recipient, message), so the same input always gives the same output.
 * Only used where that is intended (the protobuf wrapping of our own config messages).
 */
export function encryptForRecipientDeterministic(edSk: Uint8Array, recipientX25519: Uint8Array, message: Uint8Array): Uint8Array {
  const s = sodium();
  if (edSk.length !== 64) throw new Error('expected 64 byte ed25519 secret key');
  if (recipientX25519.length !== 32) throw new Error('expected 32 byte recipient key');
  const edPk = edSk.subarray(32);
  const sig = s.crypto_sign_detached(concat(message, edPk, recipientX25519), edSk);
  const signed = concat(message, edPk, sig);
  const seed = s.crypto_generichash(32, concat(edSk.subarray(0, 32), recipientX25519, message), BOX_HASHKEY);
  const eph = s.crypto_box_seed_keypair(seed);
  const nonce = s.crypto_generichash(24, concat(eph.publicKey, recipientX25519), null);
  return concat(eph.publicKey, s.crypto_box_easy(signed, nonce, recipientX25519, eph.privateKey));
}

export function decryptIncoming(
  xPk: Uint8Array,
  xSk: Uint8Array,
  ciphertext: Uint8Array
): { plaintext: Uint8Array; senderEdPk: Uint8Array } {
  const s = sodium();
  if (ciphertext.length < s.crypto_box_SEALBYTES + 32 + 64) {
    throw new Error('Invalid incoming message: ciphertext is too small');
  }
  let buf: Uint8Array;
  try {
    buf = s.crypto_box_seal_open(ciphertext, xPk, xSk);
  } catch {
    throw new Error('Decryption failed');
  }
  const msgSize = buf.length - 32 - 64;
  const plaintext = buf.slice(0, msgSize);
  const senderEdPk = buf.slice(msgSize, msgSize + 32);
  const sig = buf.slice(msgSize + 32, msgSize + 96);
  const verifyData = concat(plaintext, senderEdPk, xPk);
  if (!s.crypto_sign_verify_detached(sig, verifyData, senderEdPk)) {
    throw new Error('Signature verification failed');
  }
  return { plaintext, senderEdPk };
}

/**
 * Validly-encoded but meaningless Ed25519 signature (R = r·B for random r, random s). Official
 * clients attach this to every non-Pro envelope so Pro and non-Pro traffic look identical.
 */
export function decoyProSig(): Uint8Array {
  const s = sodium();
  const r = s.crypto_core_ed25519_scalar_random();
  const R = s.crypto_scalarmult_ed25519_base_noclamp(r);
  const sc = s.crypto_core_ed25519_scalar_random();
  return concat(R, sc);
}

/**
 * Encode a serialized `Content` for a 1o1 recipient (or for ourselves, as a sync message):
 * pad -> sign+seal -> Envelope -> WebSocketMessage. The result is what gets base64'd into `store`.
 */
export function encodeFor1o1(
  content: Uint8Array,
  sender: Identity,
  sentTimestampMs: number,
  recipientSessionId: string
): Uint8Array {
  const recipientX = sessionIdToX25519(recipientSessionId);
  const ciphertext = encryptForRecipient(sender.edSk, recipientX, padMessage(content));
  const envelope = SessionProtos.Envelope.create({
    type: SessionProtos.Envelope.Type.SESSION_MESSAGE,
    sourceDevice: 1,
    timestamp: sentTimestampMs,
    content: ciphertext,
    proSig: decoyProSig(),
  });
  const envBytes = SessionProtos.Envelope.encode(envelope).finish();
  const ws = WebSocketProtos.WebSocketMessage.create({
    type: WebSocketProtos.WebSocketMessage.Type.REQUEST,
    request: { verb: '', path: '', requestId: 0, body: envBytes },
  });
  return WebSocketProtos.WebSocketMessage.encode(ws).finish();
}

export type Decoded1o1 = {
  envelopeTimestamp: number;
  senderSessionId: string;
  senderEdPk: Uint8Array;
  content: SessionProtos.Content;
  /** unpadded Content bytes */
  contentBytes: Uint8Array;
};

/** A v1 1o1 payload is a protobuf and can never start with 0x00; newer formats will. */
export function isNewerFormat(data: Uint8Array): boolean {
  return data.length > 0 && data[0] === 0x00;
}

export function decode1o1(data: Uint8Array, us: Identity): Decoded1o1 {
  const ws = WebSocketProtos.WebSocketMessage.decode(data);
  if (!ws.request || !ws.request.body || !ws.request.body.length) {
    throw new Error('websocket wrapped envelope is missing its body');
  }
  const env = SessionProtos.Envelope.decode(ws.request.body);
  if (!env.content || !env.content.length) throw new Error('envelope is missing content');
  if (env.source && env.source.length !== 0 && env.source.length !== 64) {
    throw new Error('envelope source has an unexpected size');
  }
  if (env.proSig && env.proSig.length && env.proSig.length !== 64) {
    throw new Error('envelope pro signature has the wrong size');
  }
  const { plaintext, senderEdPk } = decryptIncoming(us.xPk, us.xSk, env.content);
  const contentBytes = unpadMessage(plaintext);
  const content = SessionProtos.Content.decode(contentBytes);
  const senderX = sodium().crypto_sign_ed25519_pk_to_curve25519(senderEdPk);
  return {
    envelopeTimestamp: num(env.timestamp),
    senderSessionId: `05${toHex(senderX)}`,
    senderEdPk,
    content,
    contentBytes,
  };
}

/**
 * Top level protobuf field numbers, or null if malformed. Used (like the official clients) to
 * recognise content types newer than this client knows about.
 */
export function topLevelFieldNumbers(bytes: Uint8Array): Array<number> | null {
  let i = 0;
  const out: Array<number> = [];
  const varint = (): number | null => {
    let v = 0;
    for (let k = 0; k < 10 && i < bytes.length; k++) {
      const b = bytes[i++];
      v += (b & 0x7f) * 2 ** (7 * k);
      if ((b & 0x80) === 0) return v;
    }
    return null;
  };
  while (i < bytes.length) {
    const key = varint();
    if (key === null) return null;
    const field = Math.floor(key / 8);
    if (field < 1 || field > 2 ** 31 - 1) return null;
    switch (key % 8) {
      case 0:
        if (varint() === null) return null;
        break;
      case 1:
        i += 8;
        break;
      case 2: {
        const len = varint();
        if (len === null || len > bytes.length - i) return null;
        i += len;
        break;
      }
      case 5:
        i += 4;
        break;
      default:
        return null;
    }
    if (i > bytes.length) return null;
    out.push(field);
  }
  return out;
}

export const HIGHEST_KNOWN_CONTENT_FIELD = 18;

export function hasUnknownContentType(contentBytes: Uint8Array): boolean {
  return (topLevelFieldNumbers(contentBytes) ?? []).some(f => f > HIGHEST_KNOWN_CONTENT_FIELD);
}

export function sameKey(a: string, b: Uint8Array) {
  return bytesEqual(fromHex(a), b);
}
