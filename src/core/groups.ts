// Session "groups v2" (03-prefixed closed groups) cryptography and config handling, ported from
// libsession-util:
//   src/config/groups/keys.cpp   key messages (rekey, supplements, load_key_message), subaccounts
//   src/multi_encrypt.cpp        encrypt/decrypt_for_multiple(_simple)
//   src/xed25519-tweetnacl.cpp   X25519 -> Ed25519 pubkey (positive alternative)
//   src/session_encrypt.cpp      encrypt_for_group / decrypt_group_message
//   src/config.cpp               signed ConfigMessage parsing, diffs, lagged diffs, serialization
import { decompress as zstdDecompress } from 'fzstd';
import { BtDict, BtValue, btBytes, btDecode, btDict, btEncode, btInt, btStr, latin1ToBytes } from './bt';
import { bytesEqual, concat, fromHex, toBase64, toHex, u64be, utf8 } from './bytes';
import type { Identity } from './keys';
import { SessionProtos, num } from './proto';
import { decoyProSig } from './protocol';
import { sodium } from './sodium';

export const GROUP_NS = {
  Messages: 11,
  Keys: 12,
  Info: 13,
  Members: 14,
  RevokedRetrievable: -11,
} as const;

export const MESSAGE_KEY_MULTIPLE = 45;
export const KEY_EXPIRY_MS = 2 * 30 * 24 * 3600 * 1000;
const ENC_KEY_HASH_KEY = 'SessionGroupKeyGen';
const SEED_HASH_KEY = 'SessionGroupKeySeed';
const ADMIN_KEY_HASH_KEY = 'SessionGroupKeyAdminKey';
const MEMBER_KEY_HASH_KEY = 'SessionGroupKeyMemberKey';
const JUNK_SEED_HASH_KEY = 'SessionGroupJunkMembers';
export const KICKED_DOMAIN = 'SessionGroupKickedMessage';

export function isGroupId(id: string) {
  return /^03[0-9a-f]{64}$/.test(id);
}

export function groupPkFromId(id: string): Uint8Array {
  if (!isGroupId(id)) throw new Error('not a group id');
  return fromHex(id.slice(2));
}

function blake2b(outLen: number, parts: Array<Uint8Array>, key?: Uint8Array | null): Uint8Array {
  const s = sodium();
  const st = s.crypto_generichash_init(key && key.length ? key.subarray(0, 64) : null, outLen);
  for (const p of parts) if (p.length) s.crypto_generichash_update(st, p);
  return s.crypto_generichash_final(st, outLen);
}

/** H(group_seed[0:32], key=<string>) — 32 bytes; only computable by admins */
export function seedHash(groupSeed: Uint8Array, key: string): Uint8Array {
  return blake2b(32, [groupSeed.subarray(0, 32)], utf8(key));
}

export function edToX(edPk: Uint8Array): Uint8Array {
  return sodium().crypto_sign_ed25519_pk_to_curve25519(edPk);
}

// ------------------------------------------------------------------------------------- xed25519

const P = 2n ** 255n - 19n;
function modp(a: bigint) {
  const r = a % P;
  return r < 0n ? r + P : r;
}
function modpow(b: bigint, e: bigint) {
  let r = 1n;
  let x = modp(b);
  let k = e;
  while (k > 0n) {
    if (k & 1n) r = modp(r * x);
    x = modp(x * x);
    k >>= 1n;
  }
  return r;
}

/** The positive Ed25519 pubkey corresponding to an X25519 pubkey: y = (u-1)/(u+1). */
export function xedPubkey(xPk: Uint8Array): Uint8Array {
  let u = 0n;
  for (let i = 31; i >= 0; i--) u = (u << 8n) | BigInt(i === 31 ? xPk[i] & 0x7f : xPk[i]);
  u = modp(u);
  const y = modp((u - 1n) * modpow(u + 1n, P - 2n));
  const out = new Uint8Array(32);
  let v = y;
  for (let i = 0; i < 32; i++) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

// ---------------------------------------------------------------------------------- multi-encrypt

function multiKey(a: Uint8Array, A: Uint8Array, B: Uint8Array, encrypting: boolean, domain: string): Uint8Array {
  const shared = sodium().crypto_scalarmult(a, B);
  const S = encrypting ? A : B;
  const R = encrypting ? B : A;
  const k = blake2b(32, [shared, S, R], utf8(domain));
  shared.fill(0);
  return k;
}

function xchachaEncrypt(msg: Uint8Array, nonce: Uint8Array, key: Uint8Array) {
  return sodium().crypto_aead_xchacha20poly1305_ietf_encrypt(msg, null, null, nonce.subarray(0, 24), key);
}

function xchachaDecrypt(ct: Uint8Array, nonce: Uint8Array, key: Uint8Array): Uint8Array | null {
  if (ct.length < 16) return null;
  try {
    return sodium().crypto_aead_xchacha20poly1305_ietf_decrypt(null, ct, null, nonce.subarray(0, 24), key);
  } catch {
    return null;
  }
}

export function encryptForMultiple(
  messages: Array<Uint8Array>,
  recipientsX: Array<Uint8Array>,
  nonce: Uint8Array,
  senderXSk: Uint8Array,
  senderXPk: Uint8Array,
  domain: string
): Array<Uint8Array> {
  const out: Array<Uint8Array> = [];
  recipientsX.forEach((r, i) => {
    let key: Uint8Array;
    try {
      key = multiKey(senderXSk, senderXPk, r, true, domain);
    } catch {
      return; // ignore invalid recipients (libsession: ignore_invalid_recipient)
    }
    out.push(xchachaEncrypt(messages.length === 1 ? messages[0] : messages[i], nonce, key));
    key.fill(0);
  });
  return out;
}

export function decryptForMultiple(
  ciphertexts: Array<Uint8Array>,
  nonce: Uint8Array,
  ourXSk: Uint8Array,
  ourXPk: Uint8Array,
  senderXPk: Uint8Array,
  domain: string
): Uint8Array | null {
  const key = multiKey(ourXSk, ourXPk, senderXPk, false, domain);
  try {
    for (const c of ciphertexts) {
      const p = xchachaDecrypt(c, nonce, key);
      if (p) return p;
    }
    return null;
  } finally {
    key.fill(0);
  }
}

/** bt-dict {"#": nonce, "e": [ciphertexts]} (encrypt_for_multiple_simple) */
export function decryptForMultipleSimple(encoded: Uint8Array, us: Identity, senderEdPk: Uint8Array, domain: string): Uint8Array | null {
  try {
    const d = btDecode(encoded);
    if (!(d instanceof Map)) return null;
    const nonce = btBytes(d.get('#'));
    const list = d.get('e');
    if (!nonce || nonce.length !== 24 || !Array.isArray(list)) return null;
    return decryptForMultiple(list.filter((x): x is Uint8Array => x instanceof Uint8Array), nonce, us.xSk, us.xPk, edToX(senderEdPk), domain);
  } catch {
    return null;
  }
}

export function encryptForMultipleSimple(
  messages: Array<Uint8Array>,
  recipientsX: Array<Uint8Array>,
  senderEdSk: Uint8Array,
  domain: string
): Uint8Array {
  const s = sodium();
  const nonce = s.randombytes_buf(24);
  const xSk = s.crypto_sign_ed25519_sk_to_curve25519(senderEdSk);
  const xPk = edToX(senderEdSk.subarray(32));
  const enc = encryptForMultiple(messages, recipientsX, nonce, xSk, xPk, domain);
  xSk.fill(0);
  const d: BtDict = new Map<string, BtValue>([
    ['#', nonce],
    ['e', enc],
  ]);
  return btEncode(d);
}

// ------------------------------------------------------------------------------ signed bt dicts

/**
 * Finds the byte offset of the "1:~" signature key at the top level of a bt dict, and returns
 * the signed prefix and signature (libsession/oxenc: everything from the leading 'd' up to the
 * signature key is signed).
 */
export function splitSignedDict(data: Uint8Array): { signed: Uint8Array; sig: Uint8Array } | null {
  if (data[0] !== 0x64) return null;
  let pos = 1;
  const skip = (): void => {
    const c = data[pos];
    if (c === 0x69) {
      pos = data.indexOf(0x65, pos) + 1;
    } else if (c === 0x6c || c === 0x64) {
      pos++;
      while (data[pos] !== 0x65) {
        if (pos >= data.length) throw new Error('bad bt');
        skip();
      }
      pos++;
    } else if (c >= 0x30 && c <= 0x39) {
      const colon = data.indexOf(0x3a, pos);
      const len = Number(new TextDecoder().decode(data.subarray(pos, colon)));
      pos = colon + 1 + len;
    } else throw new Error('bad bt');
  };
  while (pos < data.length && data[pos] !== 0x65) {
    const keyStart = pos;
    // key
    const colon = data.indexOf(0x3a, pos);
    const klen = Number(new TextDecoder().decode(data.subarray(pos, colon)));
    const key = data.subarray(colon + 1, colon + 1 + klen);
    pos = colon + 1 + klen;
    if (klen === 1 && key[0] === 0x7e /* ~ */) {
      const vstart = pos;
      skip();
      const sigBt = btDecode(data.subarray(vstart, pos));
      if (!(sigBt instanceof Uint8Array)) return null;
      return { signed: data.subarray(0, keyStart), sig: sigBt };
    }
    skip();
  }
  return null;
}

function verifySignedDict(data: Uint8Array, groupEdPk: Uint8Array): boolean {
  const parts = splitSignedDict(data);
  if (!parts || parts.sig.length !== 64) return false;
  return sodium().crypto_sign_verify_detached(parts.sig, parts.signed, groupEdPk);
}

/** Appends the "1:~64:<sig>" entry (signing everything before it) and closes the dict. */
function signDict(entriesEncodedWithoutClose: Uint8Array, groupSk: Uint8Array): Uint8Array {
  const sig = sodium().crypto_sign_detached(entriesEncodedWithoutClose, groupSk);
  return concat(entriesEncodedWithoutClose, utf8('1:~64:'), sig, utf8('e'));
}

/** bt-encodes a dict without the final 'e' (entries are written in sorted key order) */
function encodeDictOpen(d: BtDict): Uint8Array {
  const full = btEncode(d);
  return full.subarray(0, full.length - 1);
}

// ------------------------------------------------------------------------------------- keys

export type GroupKey = { key: Uint8Array; generation: number; timestamp: number };

export type ParsedKeysMessage = { keys: Array<GroupKey>; maxGen: number | null };

/**
 * load_key_message: decrypts our key(s) out of a keys message (namespace 12). Throws if the
 * message is malformed or not signed by the group.
 */
export function parseKeysMessage(
  data: Uint8Array,
  groupEdPk: Uint8Array,
  timestampMs: number,
  who: { member: Identity } | { adminSeed: Uint8Array }
): ParsedKeysMessage {
  const d = btDecode(data);
  if (!(d instanceof Map)) throw new Error('keys message is not a dict');
  if (!verifySignedDict(data, groupEdPk)) throw new Error('keys message signature is invalid');
  const nonce = btBytes(d.get('#'));
  if (!nonce || nonce.length !== 24) throw new Error('keys message has no nonce');
  const groupXPk = edToX(groupEdPk);
  const isAdmin = 'adminSeed' in who;
  let memberXSk: Uint8Array | null = null;
  let memberXPk: Uint8Array | null = null;
  if (!isAdmin) {
    memberXSk = who.member.xSk;
    memberXPk = who.member.xPk;
  }

  const supp = d.get('+');
  if (Array.isArray(supp)) {
    const cts = supp.filter((x): x is Uint8Array => x instanceof Uint8Array);
    if (cts.some(c => c.length < 52 + 16)) throw new Error('supplemental key message has an invalid entry');
    const G = d.get('G');
    if (typeof G !== 'number') throw new Error('supplemental key message is missing G');
    if (isAdmin) return { keys: [], maxGen: G };
    const plain = decryptForMultiple(cts, nonce, memberXSk!, memberXPk!, groupXPk, MEMBER_KEY_HASH_KEY);
    if (!plain) return { keys: [], maxGen: G };
    const list = btDecode(plain);
    if (!Array.isArray(list)) throw new Error('invalid supplemental key list');
    const keys: Array<GroupKey> = [];
    for (const item of list) {
      const kd = btDict(item);
      const k = btBytes(kd?.get('k'));
      if (!kd || !k || k.length !== 32 || typeof kd.get('g') !== 'number' || typeof kd.get('t') !== 'number') {
        throw new Error('invalid supplemental key entry');
      }
      keys.push({ key: k.slice(), generation: btInt(kd.get('g')), timestamp: btInt(kd.get('t')) });
    }
    return { keys, maxGen: G };
  }

  const G = d.get('G');
  if (typeof G !== 'number' || G < 0) throw new Error('keys message is missing its generation');
  const K = btBytes(d.get('K'));
  if (!K || K.length !== 48) throw new Error('keys message has an invalid admin key');
  const k = d.get('k');
  if (!Array.isArray(k)) throw new Error('keys message is missing member keys');
  const memberKeys = k.map(x => {
    if (!(x instanceof Uint8Array) || x.length !== 48) throw new Error('keys message has an invalid member key');
    return x;
  });
  if (memberKeys.length % MESSAGE_KEY_MULTIPLE !== 0) throw new Error('member key list has the wrong size');
  let key: Uint8Array | null = null;
  if (isAdmin) {
    key = xchachaDecrypt(K, nonce, seedHash(who.adminSeed, ADMIN_KEY_HASH_KEY));
    if (!key) throw new Error('failed to decrypt admin key from key message');
  } else {
    key = decryptForMultiple(memberKeys, nonce, memberXSk!, memberXPk!, groupXPk, MEMBER_KEY_HASH_KEY);
  }
  if (!key) return { keys: [], maxGen: G };
  return { keys: [{ key, generation: G, timestamp: timestampMs }], maxGen: null };
}

/** Inserts keys keeping (generation, timestamp, key) order and expiring superseded keys. */
export function mergeKeys(existing: Array<GroupKey>, incoming: Array<GroupKey>): Array<GroupKey> {
  const keys = existing.slice();
  for (const nk of incoming) {
    if (keys.some(k => k.generation === nk.generation && bytesEqual(k.key, nk.key))) continue;
    keys.push(nk);
  }
  keys.sort((a, b) => a.generation - b.generation || a.timestamp - b.timestamp || cmpBytes(a.key, b.key));
  // remove_expired
  if (keys.length >= 2) {
    const last = keys[keys.length - 1].timestamp;
    let start = 0;
    for (let i = 0; i < keys.length; ) {
      let j = i + 1;
      while (j < keys.length && keys[j].generation === keys[i].generation) j++;
      if (j >= keys.length) break;
      if (keys[j].timestamp + KEY_EXPIRY_MS < last) start = j;
      else break;
      i = j;
    }
    return keys.slice(start);
  }
  return keys;
}

function cmpBytes(a: Uint8Array, b: Uint8Array) {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

/** most recent first (encryption key first) */
export function keysNewestFirst(keys: Array<GroupKey>): Array<Uint8Array> {
  return keys.slice().reverse().map(k => k.key);
}

/** Admin: build a full keys message for `members` (all session ids, incl. admins), generation `gen`. */
export function buildRekey(groupSk: Uint8Array, members: Array<string>, gen: number): { message: Uint8Array; key: Uint8Array } {
  const s = sodium();
  const seed = groupSk.subarray(0, 32);
  const groupXPk = edToX(groupSk.subarray(32));
  const groupXSk = s.crypto_sign_ed25519_sk_to_curve25519(groupSk);
  const sorted = [...members].sort();
  const h2 = seedHash(seed, SEED_HASH_KEY);
  const h1 = blake2b(56, [...sorted.map(m => utf8(m)), utf8(String(gen)), h2], utf8(ENC_KEY_HASH_KEY));
  const encKey = h1.slice(0, 32);
  const nonce = h1.slice(32, 56);
  const K = xchachaEncrypt(encKey, nonce, seedHash(seed, ADMIN_KEY_HASH_KEY));
  const memberXs = sorted.map(m => fromHex(m.slice(2)));
  const k = encryptForMultiple([encKey], memberXs, nonce, groupXSk, groupXPk, MEMBER_KEY_HASH_KEY);
  if (k.length % MESSAGE_KEY_MULTIPLE) {
    const nJunk = MESSAGE_KEY_MULTIPLE - (k.length % MESSAGE_KEY_MULTIPLE);
    const rngSeed = blake2b(32, [h1, groupSk], utf8(JUNK_SEED_HASH_KEY));
    const junk = s.randombytes_buf_deterministic(48 * nJunk, rngSeed);
    for (let i = 0; i < nJunk; i++) k.push(junk.slice(i * 48, (i + 1) * 48));
  }
  groupXSk.fill(0);
  const d: BtDict = new Map<string, BtValue>([
    ['#', nonce],
    ['G', gen],
    ['K', K],
    ['k', k],
  ]);
  return { message: signDict(encodeDictOpen(d), groupSk), key: encKey };
}

/** Admin: give `sids` access to the existing keys (used when adding members with history). */
export function buildKeySupplement(groupSk: Uint8Array, keys: Array<GroupKey>, sids: Array<string>): Uint8Array {
  const s = sodium();
  if (!keys.length) throw new Error('no keys to supplement');
  const seed = groupSk.subarray(0, 32);
  const groupXPk = edToX(groupSk.subarray(32));
  const groupXSk = s.crypto_sign_ed25519_sk_to_curve25519(groupSk);
  const supp = btEncode(
    keys.map(
      k =>
        new Map<string, BtValue>([
          ['g', k.generation],
          ['k', k.key],
          ['t', k.timestamp],
        ])
    )
  );
  const nonce = blake2b(24, [...sids.map(x => utf8(x)), supp, seedHash(seed, SEED_HASH_KEY)], utf8(ENC_KEY_HASH_KEY));
  const enc = encryptForMultiple([supp], sids.map(x => fromHex(x.slice(2))), nonce, groupXSk, groupXPk, MEMBER_KEY_HASH_KEY);
  groupXSk.fill(0);
  const d: BtDict = new Map<string, BtValue>([
    ['#', nonce],
    ['+', enc],
    ['G', keys[keys.length - 1].generation],
  ]);
  return signDict(encodeDictOpen(d), groupSk);
}

// -------------------------------------------------------------------------------- subaccounts

const SUBACC_READ = 0b0001;
const SUBACC_WRITE = 0b0010;
const SUBACC_DEL = 0b0100;
const SUBACC_ANY_PREFIX = 0b1000;

function subaccountBlindFactor(groupSk: Uint8Array, memberX: Uint8Array): Uint8Array {
  const mask = seedHash(groupSk.subarray(0, 32), 'SessionGroupSubaccountMask');
  const h = blake2b(64, [new Uint8Array([0x05]), memberX, new Uint8Array([0x03]), groupSk.subarray(32)], mask);
  return sodium().crypto_core_ed25519_scalar_reduce(h);
}

/** Admin: the 100 byte auth data (0x03 || flags || 0 || 0 || k || sig) given to a member. */
export function makeSubaccount(groupSk: Uint8Array, memberSessionId: string, write = true, del = false): Uint8Array {
  const s = sodium();
  const X = fromHex(memberSessionId.slice(2));
  const k = subaccountBlindFactor(groupSk, X);
  const T = xedPubkey(X);
  const kT = s.crypto_scalarmult_ed25519_noclamp(k, T);
  const head = new Uint8Array([0x03, SUBACC_READ | (write ? SUBACC_WRITE : 0) | (del ? SUBACC_DEL : 0), 0, 0]);
  const sig = s.crypto_sign_detached(concat(head, kT), groupSk);
  return concat(head, k, sig);
}

/** Admin: the subaccount token (flags || kT) used for revocation. */
export function subaccountToken(groupSk: Uint8Array, memberSessionId: string, write = true, del = false): Uint8Array {
  const s = sodium();
  const X = fromHex(memberSessionId.slice(2));
  const k = subaccountBlindFactor(groupSk, X);
  const kT = s.crypto_scalarmult_ed25519_noclamp(k, xedPubkey(X));
  return concat(new Uint8Array([0x03, SUBACC_READ | (write ? SUBACC_WRITE : 0) | (del ? SUBACC_DEL : 0), 0, 0]), kT);
}

/** Member: sign a storage-server request with our subaccount (swarm_subaccount_sign). */
export function subaccountSign(user: Identity, authData: Uint8Array, msg: Uint8Array): { subaccount: string; subaccount_sig: string; signature: string } {
  const s = sodium();
  if (authData.length !== 100) throw new Error('invalid subaccount auth data');
  const k = authData.subarray(4, 36);
  const T = user.edPk.slice();
  const neg = (T[31] & 0x80) !== 0;
  T[31] &= 0x7f;
  const kT = s.crypto_scalarmult_ed25519_noclamp(k, T);
  const token = concat(authData.subarray(0, 4), kT);
  const subSig = authData.subarray(36);
  let t = s.crypto_sign_ed25519_sk_to_curve25519(user.edSk);
  if (neg) t = s.crypto_core_ed25519_scalar_negate(t);
  const kt = s.crypto_core_ed25519_scalar_mul(k, t);
  const hseed = blake2b(32, [user.edSk.subarray(0, 32)], utf8('SubaccountSeed'));
  const r = s.crypto_core_ed25519_scalar_reduce(blake2b(64, [hseed, kT, msg], utf8('SubaccountSig')));
  const R = s.crypto_scalarmult_ed25519_base_noclamp(r);
  const hram = s.crypto_hash_sha512(concat(R, kT, msg));
  const S = s.crypto_core_ed25519_scalar_add(s.crypto_core_ed25519_scalar_mul(s.crypto_core_ed25519_scalar_reduce(hram), kt), r);
  t.fill(0);
  kt.fill(0);
  return { subaccount: toBase64(token), subaccount_sig: toBase64(subSig), signature: toBase64(concat(R, S)) };
}

export function verifySubaccount(groupId: string, user: Identity, authData: Uint8Array, write = false, del = false): boolean {
  const s = sodium();
  if (authData.length !== 100) return false;
  const prefix = authData.subarray(0, 4);
  if (prefix[0] !== 0x03 && !(prefix[1] & SUBACC_ANY_PREFIX)) return false;
  if (!(prefix[1] & SUBACC_READ)) return false;
  if (write && !(prefix[1] & SUBACC_WRITE)) return false;
  if (del && !(prefix[1] & SUBACC_DEL)) return false;
  const T = user.edPk.slice();
  T[31] &= 0x7f;
  try {
    const kT = s.crypto_scalarmult_ed25519_noclamp(authData.subarray(4, 36), T);
    return s.crypto_sign_verify_detached(authData.subarray(36), concat(prefix, kT), groupPkFromId(groupId));
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------------- group messages

const GROUP_ENCRYPT_OVERHEAD = 24 + 16;

export function encryptForGroup(userEdSk: Uint8Array, groupEdPk: Uint8Array, encKey: Uint8Array, plaintext: Uint8Array, padding = 256): Uint8Array {
  const s = sodium();
  const sig = s.crypto_sign_detached(concat(plaintext, groupEdPk), userEdSk);
  const d: BtDict = new Map<string, BtValue>([
    ['', 1],
    ['a', userEdSk.slice(32, 64)],
    ['d', plaintext],
    ['s', sig],
  ]);
  let encoded = btEncode(d);
  const finalLen = GROUP_ENCRYPT_OVERHEAD + encoded.length;
  if (padding > 1 && finalLen % padding !== 0) {
    encoded = concat(encoded, new Uint8Array(padding - (finalLen % padding)));
  }
  const nonce = s.randombytes_buf(24);
  return concat(nonce, s.crypto_aead_xchacha20poly1305_ietf_encrypt(encoded, null, null, nonce, encKey.subarray(0, 32)));
}

export function decryptGroupMessage(keys: Array<Uint8Array>, groupEdPk: Uint8Array, ciphertext: Uint8Array): { sessionId: string; plaintext: Uint8Array } {
  const s = sodium();
  if (ciphertext.length < GROUP_ENCRYPT_OVERHEAD) throw new Error('ciphertext too small');
  const nonce = ciphertext.subarray(0, 24);
  const ct = ciphertext.subarray(24);
  let plain: Uint8Array | null = null;
  for (const k of keys) {
    plain = xchachaDecrypt(ct, nonce, k.subarray(0, 32));
    if (plain) break;
  }
  if (!plain) throw new Error('unable to decrypt ciphertext with any current group keys');
  let end = plain.length;
  while (end > 0 && plain[end - 1] === 0) end--;
  plain = plain.subarray(0, end);
  if (!plain.length || plain[0] !== 0x64 || plain[plain.length - 1] !== 0x65) throw new Error('decrypted data is not a bencoded dict');
  const d = btDecode(plain);
  if (!(d instanceof Map)) throw new Error('decrypted data is not a dict');
  if (btInt(d.get('')) !== 1) throw new Error('unsupported group message version');
  const edPk = btBytes(d.get('a'));
  if (!edPk || edPk.length !== 32) throw new Error('missing author key');
  const sig = btBytes(d.get('s'));
  if (!sig || sig.length !== 64) throw new Error('missing signature');
  const data = btBytes(d.get('d'));
  const z = btBytes(d.get('z'));
  if ((data && z) || (!data && !z)) throw new Error('invalid group message payload');
  const raw = (data ?? z)!;
  if (!raw.length) throw new Error('empty group message');
  if (!s.crypto_sign_verify_detached(sig, concat(raw, groupEdPk), edPk)) throw new Error('message signature failed validation');
  const xPk = s.crypto_sign_ed25519_pk_to_curve25519(edPk);
  const out = z ? zstdDecompress(raw) : raw.slice();
  if (out.length > 1_000_000) throw new Error('group message too large');
  return { sessionId: `05${toHex(xPk)}`, plaintext: out };
}

export function encodeForGroup(content: Uint8Array, sender: Identity, sentAt: number, groupId: string, encKey: Uint8Array): Uint8Array {
  const env = SessionProtos.Envelope.encode({
    type: SessionProtos.Envelope.Type.CLOSED_GROUP_MESSAGE,
    sourceDevice: 1,
    timestamp: sentAt,
    content,
    proSig: decoyProSig(),
  }).finish();
  return encryptForGroup(sender.edSk, groupPkFromId(groupId), encKey, env);
}

export function decodeGroupEnvelope(data: Uint8Array, keys: Array<Uint8Array>, groupId: string) {
  const { sessionId, plaintext } = decryptGroupMessage(keys, groupPkFromId(groupId), data);
  const env = SessionProtos.Envelope.decode(plaintext);
  if (!env.content?.length) throw new Error('group envelope has no content');
  const content = SessionProtos.Content.decode(env.content);
  return { sender: sessionId, envelopeTimestamp: num(env.timestamp), content, contentBytes: env.content };
}

// ------------------------------------------------------------------------- config messages

export type LaggedDiff = { seqno: number; hash: Uint8Array; diff: BtDict };

export type ConfigMessage = {
  seqno: number;
  data: BtDict;
  lagged: Array<LaggedDiff>;
  diff: BtDict;
  hash: Uint8Array;
  serialized: Uint8Array;
};

const LAG = 5;

/** Parses + verifies (when groupEdPk is given) a serialized ConfigMessage ("d1:#i..e1:&d..e..."). */
export function parseConfigMessage(serialized: Uint8Array, groupEdPk: Uint8Array | null): ConfigMessage {
  const top = btDecode(serialized);
  if (!(top instanceof Map)) throw new Error('config is not a dict');
  const keys = [...top.keys()];
  if (keys[0] !== '#') throw new Error('Invalid config: first key must be "#"');
  const data = btDict(top.get('&'));
  if (!data) throw new Error('config is missing its data');
  if (groupEdPk) {
    if (!verifySignedDict(serialized, groupEdPk)) throw new Error('config signature failed verification');
  }
  const seqno = btInt(top.get('#'));
  const lagged: Array<LaggedDiff> = [];
  const l = top.get('<');
  if (Array.isArray(l)) {
    for (const row of l) {
      if (!Array.isArray(row) || row.length !== 3) throw new Error('invalid lagged diff');
      const [ls, lh, ld] = row;
      if (typeof ls !== 'number' || !(lh instanceof Uint8Array) || lh.length !== 32 || !(ld instanceof Map)) throw new Error('invalid lagged diff');
      if (ls >= seqno) throw new Error('lagged seqno >= current seqno');
      if (ls <= seqno - LAG) continue;
      lagged.push({ seqno: ls, hash: lh, diff: ld });
    }
  }
  const diff = btDict(top.get('=')) ?? new Map();
  return { seqno, data, lagged, diff, hash: blake2b(32, [serialized]), serialized };
}

/** Picks the current config the way a non-admin libsession client does (no merging). */
export function selectConfig(configs: Array<ConfigMessage>): ConfigMessage | null {
  if (!configs.length) return null;
  const maxSeq = Math.max(...configs.map(c => c.seqno));
  const live = configs.filter((c, i) => {
    if (c.seqno + LAG <= maxSeq) return false;
    for (let j = 0; j < configs.length; j++) {
      if (i === j) continue;
      const o = configs[j];
      if (o.lagged.some(x => x.seqno === c.seqno && bytesEqual(x.hash, c.hash))) return false;
      if (j < i && o.seqno === c.seqno && bytesEqual(o.hash, c.hash)) return false;
    }
    return true;
  });
  const pool = live.length ? live : configs;
  pool.sort((a, b) => b.seqno - a.seqno || cmpBytes(b.hash, a.hash));
  return pool[0];
}

function isScalar(v: BtValue | undefined): v is number | Uint8Array {
  return typeof v === 'number' || v instanceof Uint8Array;
}

function scalarEq(a: number | Uint8Array, b: number | Uint8Array) {
  if (typeof a === 'number' || typeof b === 'number') return a === b;
  return bytesEqual(a, b);
}

function scalarCmp(a: BtValue, b: BtValue): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'number') return -1;
  if (typeof b === 'number') return 1;
  return cmpBytes(a as Uint8Array, b as Uint8Array);
}

const EMPTY = new Uint8Array(0);
const DASH = utf8('-');

/** libsession diff_impl */
export function diffDicts(old: BtDict, next: BtDict): BtDict | null {
  const df: BtDict = new Map();
  const keys = [...new Set([...old.keys(), ...next.keys()])].sort();
  for (const k of keys) {
    const o = old.get(k);
    const n = next.get(k);
    if (o !== undefined && n === undefined) {
      if (o instanceof Map) df.set(k, diffDicts(o, new Map()) ?? new Map());
      else if (Array.isArray(o)) df.set(k, [[], [...o]]);
      else df.set(k, DASH);
      continue;
    }
    if (o === undefined && n !== undefined) {
      if (n instanceof Map) df.set(k, diffDicts(new Map(), n) ?? new Map());
      else if (Array.isArray(n)) df.set(k, [[...n], []]);
      else df.set(k, EMPTY);
      continue;
    }
    const typeO = o instanceof Map ? 'd' : Array.isArray(o) ? 'l' : 's';
    const typeN = n instanceof Map ? 'd' : Array.isArray(n) ? 'l' : 's';
    if (typeO !== typeN) {
      if (n instanceof Map) df.set(k, diffDicts(new Map(), n) ?? new Map());
      else if (Array.isArray(n)) df.set(k, [[...n], []]);
      else df.set(k, EMPTY);
      continue;
    }
    if (isScalar(o) && isScalar(n)) {
      if (!scalarEq(o, n)) df.set(k, EMPTY);
    } else if (o instanceof Map && n instanceof Map) {
      const sub = diffDicts(o, n);
      if (sub) df.set(k, sub);
    } else if (Array.isArray(o) && Array.isArray(n)) {
      const added = n.filter(x => !o.some(y => scalarCmp(x, y) === 0));
      const removed = o.filter(x => !n.some(y => scalarCmp(x, y) === 0));
      if (added.length || removed.length) df.set(k, [added, removed]);
    }
  }
  return df.size ? df : null;
}

/**
 * Admin: produce the next config message (seqno+1) carrying `newData`, with lagged diffs and diff
 * exactly like libsession's MutableConfigMessage::increment()+serialize(), signed by the group.
 */
export function incrementConfig(prev: ConfigMessage | null, newData: BtDict, groupSk: Uint8Array): ConfigMessage {
  const seqno = prev ? prev.seqno + 1 : 1;
  const lagged: Array<LaggedDiff> = [];
  if (prev) {
    for (const l of prev.lagged) if (l.seqno > seqno - LAG && l.seqno < seqno) lagged.push(l);
    lagged.push({ seqno: prev.seqno, hash: prev.hash, diff: prev.diff });
  }
  lagged.sort((a, b) => a.seqno - b.seqno || cmpBytes(a.hash, b.hash));
  const diff = diffDicts(prev?.data ?? new Map(), newData) ?? new Map();
  const d: BtDict = new Map<string, BtValue>([
    ['#', seqno],
    ['&', newData],
    ['<', lagged.map(l => [l.seqno, l.hash, l.diff])],
    ['=', diff],
  ]);
  const serialized = signDict(encodeDictOpen(d), groupSk);
  return { seqno, data: newData, lagged, diff, hash: blake2b(32, [serialized]), serialized };
}

/** libsession config padded_size: prefix zero padding before encryption */
export function configPaddedSize(s: number, overhead = 40): number {
  const s2 = s + overhead;
  const chunk = s2 < 5120 ? 256 : s2 < 20480 ? 1024 : s2 < 40960 ? 2048 : 5120;
  return Math.ceil(s2 / chunk) * chunk - overhead;
}

export function padConfig(msg: Uint8Array): Uint8Array {
  const target = configPaddedSize(msg.length);
  if (target <= msg.length) return msg;
  return concat(new Uint8Array(target - msg.length), msg);
}

export function configEncryptWithKey(message: Uint8Array, key: Uint8Array, domain: string): Uint8Array {
  const s = sodium();
  const k = blake2b(32, [key.subarray(0, 32), u64be(message.length), utf8(domain)]);
  const nonce = blake2b(24, [message], utf8(`libsessionutil-config-encrypted-${domain}`));
  return concat(s.crypto_aead_xchacha20poly1305_ietf_encrypt(message, null, null, nonce, k), nonce);
}

export function configDecryptWithKeys(ct: Uint8Array, keys: Array<Uint8Array>, domain: string): Uint8Array | null {
  const s = sodium();
  const len = ct.length - 40;
  if (len < 0) return null;
  const nonce = ct.subarray(ct.length - 24);
  for (const key of keys) {
    const k = blake2b(32, [key.subarray(0, 32), u64be(len), utf8(domain)]);
    try {
      return s.crypto_aead_xchacha20poly1305_ietf_decrypt(null, ct.subarray(0, ct.length - 24), null, nonce, k);
    } catch {
      /* try the next key */
    }
  }
  return null;
}

/** Decrypts a group info/members config message to its serialized ConfigMessage bytes. */
export function openGroupConfig(ct: Uint8Array, keys: Array<Uint8Array>, domain: 'groups::Info' | 'groups::Members'): Uint8Array | null {
  let plain = configDecryptWithKeys(ct, keys, domain);
  if (!plain) return null;
  let i = 0;
  while (i < plain.length && plain[i] === 0) i++;
  plain = plain.subarray(i);
  if (!plain.length) return null;
  if (plain[0] === 0x7a) plain = zstdDecompress(plain.subarray(1));
  if (plain[0] !== 0x64) return null; // multipart group configs are not used in practice (< 76kB)
  return plain;
}

export function sealGroupConfig(serialized: Uint8Array, encKey: Uint8Array, domain: 'groups::Info' | 'groups::Members'): Uint8Array {
  return configEncryptWithKey(padConfig(serialized), encKey, domain);
}

// ------------------------------------------------------------------------- info / members data

export type GroupInfo = {
  name?: string;
  description?: string;
  avatarUrl?: string;
  avatarKey?: Uint8Array;
  expirySeconds: number;
  createdSeconds: number;
  deleteBeforeSeconds: number;
  deleteAttachBeforeSeconds: number;
  destroyed: boolean;
};

export function readGroupInfo(data: BtDict): GroupInfo {
  const url = btStr(data.get('p'));
  const key = btBytes(data.get('q'));
  return {
    name: btStr(data.get('n')) || undefined,
    description: btStr(data.get('o')) || undefined,
    avatarUrl: url && key?.length === 32 ? url : undefined,
    avatarKey: url && key?.length === 32 ? key : undefined,
    expirySeconds: btInt(data.get('E')),
    createdSeconds: btInt(data.get('c')),
    deleteBeforeSeconds: btInt(data.get('d')),
    deleteAttachBeforeSeconds: btInt(data.get('D')),
    destroyed: btInt(data.get('!')) > 0,
  };
}

export type GroupMember = {
  sessionId: string;
  name?: string;
  avatarUrl?: string;
  avatarKey?: Uint8Array;
  profileUpdatedSeconds: number;
  admin: boolean;
  /** 1 sent, 2 failed, 3 not sent; 0 = accepted */
  inviteStatus: number;
  promotionStatus: number;
  removedStatus: number;
  supplement: boolean;
};

export function readGroupMembers(data: BtDict): Array<GroupMember> {
  const m = btDict(data.get('m'));
  const out: Array<GroupMember> = [];
  if (!m) return out;
  for (const [rawKey, v] of m) {
    const info = btDict(v);
    if (!info || rawKey.length !== 33 || rawKey.charCodeAt(0) !== 0x05) continue;
    const url = btStr(info.get('p'));
    const key = btBytes(info.get('q'));
    const admin = btInt(info.get('A')) > 0;
    const invite = admin ? 0 : btInt(info.get('I'));
    const promotion = btInt(info.get('P'));
    out.push({
      sessionId: toHex(latin1ToBytes(rawKey)),
      name: btStr(info.get('n')) || undefined,
      avatarUrl: url && key?.length === 32 ? url : undefined,
      avatarKey: url && key?.length === 32 ? key : undefined,
      profileUpdatedSeconds: btInt(info.get('t')),
      admin,
      inviteStatus: invite,
      promotionStatus: promotion,
      removedStatus: btInt(info.get('R')),
      supplement: invite > 0 && !(admin || promotion > 0) ? btInt(info.get('s')) > 0 : false,
    });
  }
  return out;
}

function latin1(b: Uint8Array) {
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}

export function writeGroupMember(data: BtDict, mem: GroupMember) {
  let m = btDict(data.get('m'));
  if (!m) {
    m = new Map();
    data.set('m', m);
  }
  const info: BtDict = new Map();
  info.set('n', utf8((mem.name ?? '').slice(0, 100)));
  if (mem.avatarUrl && mem.avatarKey?.length === 32) {
    info.set('p', utf8(mem.avatarUrl));
    info.set('q', mem.avatarKey);
  }
  if (mem.profileUpdatedSeconds > 0) info.set('t', mem.profileUpdatedSeconds);
  if (mem.admin) info.set('A', 1);
  if (mem.promotionStatus > 0) info.set('P', mem.promotionStatus);
  if (!mem.admin && mem.inviteStatus > 0) info.set('I', mem.inviteStatus);
  if (mem.supplement) info.set('s', 1);
  if (mem.removedStatus > 0) info.set('R', mem.removedStatus);
  m.set(latin1(fromHex(mem.sessionId)), info);
}

export function removeGroupMember(data: BtDict, sessionId: string) {
  const m = btDict(data.get('m'));
  m?.delete(latin1(fromHex(sessionId)));
  if (m && !m.size) data.delete('m');
}

export function setInfoField(data: BtDict, key: string, value: string | number | Uint8Array | null | undefined) {
  if (value === null || value === undefined || value === '' || value === 0) data.delete(key);
  else data.set(key, typeof value === 'string' ? utf8(value) : value);
}

// ----------------------------------------------------------------------- user groups (ns 5)

export type UserGroupEntry = {
  id: string;
  name?: string;
  adminSeed?: Uint8Array;
  authData?: Uint8Array;
  invited: boolean;
  joinedSeconds: number;
  priority: number;
  removedStatus: number;
};

export function readUserGroups(data: BtDict): Array<UserGroupEntry> {
  const g = btDict(data.get('g'));
  const out: Array<UserGroupEntry> = [];
  if (!g) return out;
  for (const [rawKey, v] of g) {
    const info = btDict(v);
    if (!info || rawKey.length !== 33 || rawKey.charCodeAt(0) !== 0x03) continue;
    const id = toHex(latin1ToBytes(rawKey));
    let adminSeed: Uint8Array | undefined;
    const K = btBytes(info.get('K'));
    if (K?.length === 32) {
      const kp = sodium().crypto_sign_seed_keypair(K);
      if (toHex(kp.publicKey) === id.slice(2)) adminSeed = K.slice();
    }
    const s = btBytes(info.get('s'));
    out.push({
      id,
      name: btStr(info.get('n')) || undefined,
      adminSeed,
      authData: s?.length === 100 ? s.slice() : undefined,
      invited: btInt(info.get('i')) > 0,
      joinedSeconds: btInt(info.get('j')),
      priority: btInt(info.get('+')),
      removedStatus: btInt(info.get('r')),
    });
  }
  return out;
}

export function groupSkFromSeed(seed: Uint8Array): Uint8Array {
  return sodium().crypto_sign_seed_keypair(seed).privateKey;
}
