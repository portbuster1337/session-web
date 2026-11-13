// Blinded IDs for communities (SOGS), like libsession's session/blinding.hpp ("blind15"). On a
// community server, an account appears as 15 || k·A, where A is its Ed25519 public key and k a
// scalar derived from the server's public key: different on every server, and not linkable to the
// Account ID without knowing it. Requests to the server and messages posted to it are signed with
// the matching blinded private key k·a.
import { concat, toHex } from './bytes';
import { sodium } from './sodium';

/** k = H(server_pk) mod L (BLAKE2b-512) */
export function blind15Factor(serverPk: Uint8Array): Uint8Array {
  if (serverPk.length !== 32) throw new Error('blind15: the server public key must be 32 bytes');
  const s = sodium();
  return s.crypto_core_ed25519_scalar_reduce(s.crypto_generichash(64, serverPk, null));
}

/** blind15_key_pair: the blinded public key k·A and private scalar k·a of an Ed25519 secret key. */
export function blind15KeyPair(edSk: Uint8Array, serverPk: Uint8Array): { pk: Uint8Array; sk: Uint8Array } {
  if (edSk.length !== 64) throw new Error('blind15: the Ed25519 secret key must be 64 bytes');
  const s = sodium();
  const k = blind15Factor(serverPk);
  const a = s.crypto_sign_ed25519_sk_to_curve25519(edSk);
  const ka = s.crypto_core_ed25519_scalar_mul(k, a);
  a.fill(0);
  return { pk: s.crypto_scalarmult_ed25519_base_noclamp(ka), sk: ka };
}

/** Our blinded ID on a server: "15" + hex(k·A). */
export function blind15Id(edSk: Uint8Array, serverPk: Uint8Array): string {
  const kp = blind15KeyPair(edSk, serverPk);
  kp.sk.fill(0);
  return `15${toHex(kp.pk)}`;
}

/**
 * blind15_sign: an Ed25519 signature by the blinded key, with libsession's deterministic nonce
 * r = H(H(sk)[32..64] || k·A || message) mod L (SHA-512 of the 64 byte secret key; Session
 * Desktop's own TypeScript hashes only the seed, which is just as valid). It verifies as a normal
 * Ed25519 signature under k·A.
 */
export function blind15Sign(edSk: Uint8Array, serverPk: Uint8Array, message: Uint8Array): Uint8Array {
  const s = sodium();
  const { pk: kA, sk: ka } = blind15KeyPair(edSk, serverPk);
  const h = s.crypto_hash_sha512(edSk);
  const r = s.crypto_core_ed25519_scalar_reduce(s.crypto_hash_sha512(concat(h.subarray(32), kA, message)));
  h.fill(0);
  const R = s.crypto_scalarmult_ed25519_base_noclamp(r);
  const hram = s.crypto_core_ed25519_scalar_reduce(s.crypto_hash_sha512(concat(R, kA, message)));
  const S = s.crypto_core_ed25519_scalar_add(r, s.crypto_core_ed25519_scalar_mul(hram, ka));
  r.fill(0);
  ka.fill(0);
  return concat(R, S);
}

// ------------------------------------------------------------- the blinded IDs of an Account ID

const P = (1n << 255n) - 19n;

function modPow(b: bigint, e: bigint): bigint {
  let r = 1n;
  b %= P;
  while (e > 0n) {
    if (e & 1n) r = (r * b) % P;
    b = (b * b) % P;
    e >>= 1n;
  }
  return r;
}

/** xed25519::pubkey: the Ed25519 public key (with a positive sign) of an X25519 one, y = (u - 1) / (u + 1). */
export function x25519ToEd25519(x: Uint8Array): Uint8Array {
  if (x.length !== 32) throw new Error('X25519 public keys are 32 bytes');
  let u = 0n;
  for (let i = 31; i >= 0; i--) u = (u << 8n) | BigInt(x[i]);
  u &= (1n << 255n) - 1n;
  u %= P;
  const y = (((u - 1n + P) % P) * modPow((u + 1n) % P, P - 2n)) % P;
  const out = new Uint8Array(32);
  let t = y;
  for (let i = 0; i < 32; i++) {
    out[i] = Number(t & 0xffn);
    t >>= 8n;
  }
  return out;
}

/**
 * blind15_id(session_id, server_pk): the two blinded IDs an Account ID can have on a server (its
 * Ed25519 key is only known up to its sign, so it is one of the two). Used to recognise someone.
 */
export function blind15IdsOf(sessionId: string, serverPk: Uint8Array): [string, string] {
  if (!/^05[0-9a-f]{64}$/.test(sessionId)) throw new Error('not an Account ID');
  const s = sodium();
  const ed = x25519ToEd25519(s.from_hex(sessionId.slice(2)));
  const kA = s.crypto_scalarmult_ed25519_noclamp(blind15Factor(serverPk), ed);
  const neg = kA.slice();
  neg[31] ^= 0x80;
  return [`15${toHex(kA)}`, `15${toHex(neg)}`];
}

// ------------------------------------------------------- messages to blinded IDs (community inboxes)
//
// session_encrypt.cpp encrypt_for_blinded_recipient / decrypt_from_blinded_recipient (15 blinding):
// someone met in a community is written to through that server's inbox, knowing only their blinded
// ID. The message carries the sender's real Ed25519 key, so the recipient learns their Account ID.

const BLINDED_ENCRYPT_VERSION = 0;

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

/** blinded15_id_from_ed: 0x15 || k·A of an Ed25519 public key (33 bytes) */
function blinded15IdFromEd(edPk: Uint8Array, serverPk: Uint8Array): Uint8Array {
  const out = new Uint8Array(33);
  out[0] = 0x15;
  out.set(sodium().crypto_scalarmult_ed25519_noclamp(blind15Factor(serverPk), edPk), 1);
  return out;
}

/**
 * blinded_shared_secret: BLAKE2b-256(a·jB || sender || recipient), where kA is our blinded ID and
 * jB theirs (33 bytes each); the sender's key comes first, whoever computes it.
 */
function blindedSharedSecret(edSk: Uint8Array, kA: Uint8Array, jB: Uint8Array, serverPk: Uint8Array, sending: boolean): Uint8Array {
  if (serverPk.length !== 32) throw new Error('Invalid server_pk: expected 32 bytes');
  if (kA.length !== 33) throw new Error('Invalid local blinded id: expected 33 bytes');
  if (jB.length !== 33) throw new Error('Invalid remote blinded id: expected 33 bytes');
  if (kA[0] !== 0x15 || jB[0] !== 0x15) throw new Error('Both ids must start with the same 0x15 prefix');
  const s = sodium();
  // (for 15 blinding a itself: j = k, so there is no double blinding)
  const a = s.crypto_sign_ed25519_sk_to_curve25519(edSk);
  const shared = s.crypto_scalarmult_ed25519_noclamp(a, jB.subarray(1));
  a.fill(0);
  const sender = sending ? kA.subarray(1) : jB.subarray(1);
  const recipient = sending ? jB.subarray(1) : kA.subarray(1);
  const key = s.crypto_generichash(32, concat(shared, sender, recipient), null);
  shared.fill(0);
  return key;
}

/** encrypt_for_blinded_recipient: 0x00 || XChaCha20-Poly1305(message || A) || nonce */
export function encryptForBlindedRecipient(edSk: Uint8Array, serverPk: Uint8Array, recipientBlindedId: Uint8Array, message: Uint8Array, nonce?: Uint8Array): Uint8Array {
  if (edSk.length !== 64) throw new Error('Invalid ed25519_privkey: expected 64 bytes');
  if (recipientBlindedId.length !== 33) throw new Error('Invalid recipient_blinded_id: expected 33 bytes');
  if (recipientBlindedId[0] !== 0x15) throw new Error('Invalid recipient_blinded_id: must start with 0x15');
  const s = sodium();
  const { pk, sk } = blind15KeyPair(edSk, serverPk);
  sk.fill(0);
  const ours = new Uint8Array(33);
  ours[0] = 0x15;
  ours.set(pk, 1);
  const key = blindedSharedSecret(edSk, ours, recipientBlindedId, serverPk, true);
  const n = nonce ?? s.randombytes_buf(s.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const ct = s.crypto_aead_xchacha20poly1305_ietf_encrypt(concat(message, edSk.subarray(32)), null, null, n, key);
  key.fill(0);
  return concat(Uint8Array.of(BLINDED_ENCRYPT_VERSION), ct, n);
}

/**
 * decrypt_from_blinded_recipient: a message to or from a blinded ID (our inbox, or our outbox),
 * and the Account ID of its sender, checked against the blinded ID it was sent from.
 */
export function decryptFromBlindedRecipient(
  edSk: Uint8Array,
  serverPk: Uint8Array,
  senderId: Uint8Array,
  recipientId: Uint8Array,
  ciphertext: Uint8Array
): { plaintext: Uint8Array; senderSessionId: string } {
  if (edSk.length !== 64) throw new Error('Invalid ed25519_privkey: expected 64 bytes');
  const s = sodium();
  const NONCE = s.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;
  const TAG = s.crypto_aead_xchacha20poly1305_ietf_ABYTES;
  if (ciphertext.length < NONCE + 1 + TAG) throw new Error('Invalid ciphertext: too short to contain valid encrypted data');
  if (recipientId.length !== 33 || senderId.length !== 33) throw new Error('Invalid blinded id: expected 33 bytes');
  const ours = blinded15IdFromEd(edSk.subarray(32), serverPk);
  const key = equalBytes(senderId, ours) ? blindedSharedSecret(edSk, senderId, recipientId, serverPk, true) : blindedSharedSecret(edSk, recipientId, senderId, serverPk, false);
  if (ciphertext[0] !== BLINDED_ENCRYPT_VERSION) throw new Error(`Invalid ciphertext: version is not ${BLINDED_ENCRYPT_VERSION}`);
  const msgSize = ciphertext.length - TAG - 1 - NONCE;
  if (msgSize < 32) throw new Error('Invalid ciphertext: innerBytes too short');
  let buf: Uint8Array;
  try {
    buf = s.crypto_aead_xchacha20poly1305_ietf_decrypt(null, ciphertext.subarray(1, 1 + msgSize + TAG), null, ciphertext.subarray(ciphertext.length - NONCE), key);
  } catch {
    throw new Error('Decryption failed');
  } finally {
    key.fill(0);
  }
  // the last 32 bytes are the sender's (unblinded) Ed25519 key
  const senderEdPk = buf.slice(buf.length - 32);
  const senderX = s.crypto_sign_ed25519_pk_to_curve25519(senderEdPk);
  const extracted = blinded15IdFromEd(senderEdPk, serverPk);
  let matched = equalBytes(senderId, extracted);
  if (!matched) {
    // (libsession tries "the negative" the same way)
    extracted[31] ^= 0x80;
    matched = equalBytes(senderId, extracted);
  }
  if (!matched) throw new Error('Blinded sender id does not match the actual sender');
  return { plaintext: buf.slice(0, buf.length - 32), senderSessionId: `05${toHex(senderX)}` };
}
