import { toHex } from './bytes';
import { sodium } from './sodium';

/**
 * A Session identity. All keys derive from the 32 byte Ed25519 seed; the account ID ("Session ID")
 * is 05 || X25519(pubkey), where the X25519 key is the birational map of the Ed25519 key.
 */
export type Identity = {
  /** 32 byte Ed25519 seed (first 16 bytes come from the recovery password) */
  seed: Uint8Array;
  edPk: Uint8Array;
  /** libsodium 64 byte secret key: seed || pubkey */
  edSk: Uint8Array;
  xPk: Uint8Array;
  xSk: Uint8Array;
  /** 66 hex chars, 05-prefixed */
  sessionId: string;
};

export function identityFromSeed(seed: Uint8Array): Identity {
  if (seed.length !== 32) throw new Error('seed must be 32 bytes');
  const s = sodium();
  const kp = s.crypto_sign_seed_keypair(seed);
  const xPk = s.crypto_sign_ed25519_pk_to_curve25519(kp.publicKey);
  const xSk = s.crypto_sign_ed25519_sk_to_curve25519(kp.privateKey);
  return {
    seed: seed.slice(),
    edPk: kp.publicKey,
    edSk: kp.privateKey,
    xPk,
    xSk,
    sessionId: `05${toHex(xPk)}`,
  };
}

export function wipeIdentity(id: Identity | null) {
  if (!id) return;
  id.seed.fill(0);
  id.edSk.fill(0);
  id.xSk.fill(0);
}

/** 05 + 64 hex chars */
export function isSessionId(str: string): boolean {
  return /^05[0-9a-f]{64}$/.test(str);
}

export function sessionIdToX25519(sessionId: string): Uint8Array {
  if (!isSessionId(sessionId)) throw new Error('not a valid Account ID');
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = parseInt(sessionId.substr(2 + i * 2, 2), 16);
  return out;
}

export function shortId(sessionId: string): string {
  return `${sessionId.slice(0, 6)}…${sessionId.slice(-4)}`;
}
