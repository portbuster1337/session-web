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
