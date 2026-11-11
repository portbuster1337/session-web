// Read-only support for libsession "user configs" (the encrypted, multi-device synced state that
// official clients push to namespaces 2..5 of the user's own swarm). Ported from libsession-util:
//   src/config/encrypt.cpp (decrypt), src/config/base.cpp (_merge / multipart / zstd),
//   src/config/protos.cpp (legacy protobuf unwrap), src/config/user_profile.cpp, contacts.cpp
//
// This client only *reads* configs (to restore display name, avatar and contacts when signing in
// with a recovery password); it never pushes them, so it cannot damage the state other devices see.
import { decompress as zstdDecompress } from 'fzstd';
import { BtDict, btBytes, btDecode, btDict, btInt, btStr } from './bt';
import { bytesEqual, concat, toHex, u64be, utf8 } from './bytes';
import { Identity } from './keys';
import { SessionProtos, WebSocketProtos, num } from './proto';
import { decryptIncoming } from './protocol';
import { sodium } from './sodium';

export const enum ConfigNamespace {
  UserProfile = 2,
  Contacts = 3,
  ConvoInfoVolatile = 4,
  UserGroups = 5,
}

const DOMAINS: Record<number, string> = {
  2: 'UserProfile',
  3: 'Contacts',
  4: 'ConvoInfoVolatile',
  5: 'UserGroups',
};

/**
 * Legacy protobuf wrapping: libsession master only accepts it for contacts/convo-info/user-groups,
 * but the libsession shipped with current clients (libsession_util_nodejs v0.7.5) also wraps
 * UserProfile. Unwrapping is attempted for all user configs and falls back to the raw message.
 */
const ACCEPTS_PROTOBUF: Record<number, boolean> = { 2: true, 3: true, 4: true, 5: true };

const KIND_FOR_NS: Record<number, number> = { 2: 1, 3: 2, 4: 3, 5: 4 };

const ENCRYPT_DATA_OVERHEAD = 40; // 16 (poly1305) + 24 (nonce)

export function configDecrypt(ciphertext: Uint8Array, keyBase: Uint8Array, domain: string): Uint8Array {
  const s = sodium();
  if (keyBase.length !== 32) throw new Error('config key must be 32 bytes');
  const messageLen = ciphertext.length - ENCRYPT_DATA_OVERHEAD;
  if (messageLen < 0) throw new Error('Decryption failed: ciphertext is too short');
  const nonce = ciphertext.subarray(ciphertext.length - 24);
  const key = s.crypto_generichash(32, concat(keyBase, u64be(messageLen), utf8(domain)), null);
  try {
    return s.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null,
      ciphertext.subarray(0, ciphertext.length - 24),
      null,
      nonce,
      key
    );
  } catch {
    throw new Error('Message decryption failed');
  }
}

/** Inverse of configDecrypt, used by tests to build fixtures. */
export function configEncrypt(message: Uint8Array, keyBase: Uint8Array, domain: string): Uint8Array {
  const s = sodium();
  const key = s.crypto_generichash(32, concat(keyBase, u64be(message.length), utf8(domain)), null);
  const nonce = s.crypto_generichash(24, message, utf8(`libsessionutil-config-encrypted-${domain}`));
  const c = s.crypto_aead_xchacha20poly1305_ietf_encrypt(message, null, null, nonce, key);
  return concat(c, nonce);
}

function stripLeadingZeros(b: Uint8Array): Uint8Array {
  let i = 0;
  while (i < b.length && b[i] === 0) i++;
  return i === b.length ? b : b.subarray(i);
}

/** Undo the legacy protobuf wrapping (WebSocketMessage > Envelope > sealed Content.sharedConfig). */
export function tryUnwrapProtobuf(data: Uint8Array, us: Identity, ns: number): Uint8Array | null {
  try {
    const ws = WebSocketProtos.WebSocketMessage.decode(data);
    if (ws.type !== WebSocketProtos.WebSocketMessage.Type.REQUEST || !ws.request?.body) return null;
    const env = SessionProtos.Envelope.decode(ws.request.body);
    if (!env.content?.length) return null;
    const { plaintext, senderEdPk } = decryptIncoming(us.xPk, us.xSk, env.content);
    if (!bytesEqual(senderEdPk, us.edPk)) return null;
    let end = plaintext.length;
    while (end > 0 && plaintext[end - 1] === 0) end--;
    if (end === 0 || plaintext[end - 1] !== 0x80) return null;
    const content = SessionProtos.Content.decode(plaintext.subarray(0, end - 1));
    const sc = content.sharedConfigMessage;
    if (!sc || sc.kind !== KIND_FOR_NS[ns] || !sc.data) return null;
    return sc.data;
  } catch {
    return null;
  }
}

export type ParsedConfig = { seqno: number; data: BtDict; hashes: Array<string> };

type Multipart = { count: number; parts: Map<number, Uint8Array>; ids: Array<string> };

/**
 * Takes all messages retrieved from a config namespace and returns the most recent config state.
 * (libsession merges concurrent configs using lagged diffs; for a read-only client the config with
 * the highest seqno is what every device converges to, which is what we use.)
 */
export function parseConfigMessages(
  messages: Array<{ hash: string; data: Uint8Array }>,
  us: Identity,
  ns: number
): ParsedConfig | null {
  const domain = DOMAINS[ns];
  if (!domain) throw new Error(`not a user config namespace: ${ns}`);
  const keyBase = us.seed.subarray(0, 32);
  const multiparts = new Map<string, Multipart>();
  const candidates: Array<ParsedConfig> = [];

  const handleFull = (plainIn: Uint8Array, ids: Array<string>) => {
    let plain = plainIn;
    if (plain[0] === 0x7a /* z */) {
      plain = zstdDecompress(plain.subarray(1));
    }
    if (plain[0] !== 0x64 /* d */) return;
    const top = btDecode(plain);
    if (!(top instanceof Map)) return;
    const seqno = btInt(top.get('#'));
    const data = btDict(top.get('&')) ?? new Map();
    candidates.push({ seqno, data, hashes: ids });
  };

  for (const msg of messages) {
    try {
      let raw = msg.data;
      if (ACCEPTS_PROTOBUF[ns]) {
        const unwrapped = tryUnwrapProtobuf(raw, us, ns);
        if (unwrapped) raw = tryUnwrapProtobuf(unwrapped, us, ns) ?? unwrapped;
      }
      let plain = configDecrypt(raw, keyBase, domain);
      plain = stripLeadingZeros(plain);
      if (!plain.length) continue;
      if (plain[0] === 0x6d /* m */) {
        const l = btDecode(plain.subarray(1));
        if (!Array.isArray(l) || l.length !== 4) continue;
        const [h, idx, cnt, chunk] = l;
        if (!(h instanceof Uint8Array) || h.length !== 32) continue;
        if (!(idx instanceof Uint8Array) || idx.length !== 1) continue;
        if (!(cnt instanceof Uint8Array) || cnt.length !== 1) continue;
        if (!(chunk instanceof Uint8Array) || !chunk.length) continue;
        const key = toHex(h);
        const mp: Multipart = multiparts.get(key) ?? { count: cnt[0], parts: new Map<number, Uint8Array>(), ids: [] };
        if (mp.count !== cnt[0] || idx[0] >= mp.count || mp.count <= 1) continue;
        mp.parts.set(idx[0], chunk);
        mp.ids.push(msg.hash);
        multiparts.set(key, mp);
        if (mp.parts.size === mp.count) {
          const ordered = [...mp.parts.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]);
          const recombined = concat(...ordered);
          const actual = sodium().crypto_generichash(32, recombined, null);
          if (!bytesEqual(actual, h)) continue;
          handleFull(stripLeadingZeros(recombined), mp.ids);
        }
        continue;
      }
      handleFull(plain, [msg.hash]);
    } catch {
      // undecryptable / not for us; ignore like libsession does
    }
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.seqno - a.seqno);
  return candidates[0];
}

export type ConfigProfile = {
  name?: string;
  avatarUrl?: string;
  avatarKey?: Uint8Array;
  updatedAtSeconds: number;
  /** Note to Self: <0 hidden, >0 pinned */
  ntsPriority: number;
};

export function readUserProfile(cfg: ParsedConfig): ConfigProfile {
  const d = cfg.data;
  const t = btInt(d.get('t'));
  const T = btInt(d.get('T'));
  const primary = t >= T;
  const url = btStr(d.get(primary ? 'p' : 'P'));
  const key = btBytes(d.get(primary ? 'q' : 'Q'));
  return {
    name: btStr(d.get('n')) || undefined,
    avatarUrl: url && key?.length === 32 ? url : undefined,
    avatarKey: url && key?.length === 32 ? key : undefined,
    updatedAtSeconds: Math.max(t, T),
    ntsPriority: btInt(d.get('+')),
  };
}

export type ConfigContact = {
  sessionId: string;
  name?: string;
  nickname?: string;
  avatarUrl?: string;
  avatarKey?: Uint8Array;
  profileUpdatedSeconds: number;
  approved: boolean;
  approvedMe: boolean;
  blocked: boolean;
  priority: number;
  expirationMode: 'off' | 'deleteAfterSend' | 'deleteAfterRead';
  expirationSeconds: number;
  createdSeconds: number;
};

export function readContacts(cfg: ParsedConfig): Array<ConfigContact> {
  const c = btDict(cfg.data.get('c'));
  if (!c) return [];
  const out: Array<ConfigContact> = [];
  for (const [rawKey, value] of c) {
    const info = btDict(value);
    if (!info || rawKey.length !== 33 || rawKey.charCodeAt(0) !== 0x05) continue;
    let hex = '';
    for (let i = 0; i < rawKey.length; i++) hex += rawKey.charCodeAt(i).toString(16).padStart(2, '0');
    const url = btStr(info.get('p'));
    const key = btBytes(info.get('q'));
    const e = btInt(info.get('e'));
    const E = btInt(info.get('E'));
    const mode = e === 1 && E > 0 ? 'deleteAfterSend' : e === 2 && E > 0 ? 'deleteAfterRead' : 'off';
    out.push({
      sessionId: hex,
      name: btStr(info.get('n')) || undefined,
      nickname: btStr(info.get('N')) || undefined,
      avatarUrl: url && key?.length === 32 ? url : undefined,
      avatarKey: url && key?.length === 32 ? key : undefined,
      profileUpdatedSeconds: btInt(info.get('t')),
      approved: btInt(info.get('a')) === 1,
      approvedMe: btInt(info.get('A')) === 1,
      blocked: btInt(info.get('b')) === 1,
      priority: btInt(info.get('+')),
      expirationMode: mode,
      expirationSeconds: mode === 'off' ? 0 : E,
      createdSeconds: btInt(info.get('j')),
    });
  }
  return out;
}

export function configSeqno(cfg: ParsedConfig | null) {
  return cfg ? num(cfg.seqno) : 0;
}
