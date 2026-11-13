// Communities (Session Open Group Servers, SOGS v3): what does not need the network.
//  - URLs, canonical like libsession's config/community.cpp (parse_partial_url, canonical_url)
//  - message payloads: encode_for_community / decode_for_community of session_protocol.cpp
//  - signatures of posted messages, and the X-SOGS-* headers that authenticate requests
//    (session-desktop sogsBlinding.ts getOpenGroupHeaders)
import { concat, fromBase64, fromHex, toBase64, toHex, utf8 } from './bytes';
import { blind15Id, blind15Sign, decryptFromBlindedRecipient, encryptForBlindedRecipient } from './blinding';
import type { Identity } from './keys';
import { padMessage, unpadMessage } from './protocol';
import { SessionProtos } from './proto';
import { sodium } from './sodium';

/** Session's own community server (session-desktop ApiUtil ourSogsUrl, defaultServerPublicKey) */
export const SESSION_SOGS = {
  base: 'https://open.getsession.org',
  pubkey: 'a03c383cf63c3c4efe67acc52112a6dd734b3a946b9545f488aaa93da7991238',
  /** other ways its address has been written (they are the same server) */
  aliases: ['http://open.getsession.org', 'http://116.203.70.33', 'https://116.203.70.33'],
};

export const ROOM_MAX_LENGTH = 64;
const BASE_URL_MAX_LENGTH = 267;
const QS_PUBKEY = '?public_key=';

export type CommunityAddress = {
  /** canonical: protocol://host[:port], lower case, no default port */
  base: string;
  /** the room token as written */
  room: string;
  /** the server's X25519 public key, hex */
  pubkey: string;
};

/** libsession parse_url + canonical_url: a base URL without a path. Throws on anything else. */
export function canonicalBaseUrl(url: string): string {
  let rest = url;
  const p = rest.indexOf('://');
  let proto = '';
  if (p >= 0) {
    const name = rest.slice(0, p).toLowerCase();
    rest = rest.slice(p + 3);
    if (name === 'http') proto = 'http://';
    else if (name === 'https') proto = 'https://';
  }
  if (!proto) throw new Error('Invalid URL: invalid/missing protocol://');
  let host = '';
  let nextAllowDot = false;
  let hasDot = false;
  while (rest) {
    const c = rest[0];
    if ((c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || c === '-') {
      host += c;
      nextAllowDot = true;
    } else if (c >= 'A' && c <= 'Z') {
      host += c.toLowerCase();
      nextAllowDot = true;
    } else if (nextAllowDot && c === '.') {
      host += '.';
      hasDot = true;
      nextAllowDot = false;
    } else break;
    rest = rest.slice(1);
  }
  if (host.length < 4 || !hasDot || host.endsWith('.')) throw new Error('Invalid URL: invalid hostname');
  let port: number | null = null;
  if (rest.startsWith(':')) {
    const m = /^:(\d{1,5})/.exec(rest);
    if (!m || Number(m[1]) > 65535) throw new Error('Invalid URL: invalid port');
    rest = rest.slice(m[0].length);
    const n = Number(m[1]);
    if (!(n === 80 && proto === 'http://') && !(n === 443 && proto === 'https://')) port = n;
  }
  // (anything else after the host is ignored, like libsession does)
  if (rest.length > 1 && rest[0] === '/') throw new Error('Invalid community URL: found unexpected trailing value');
  const out = `${proto}${host}${port !== null ? `:${port}` : ''}`;
  if (out.length > BASE_URL_MAX_LENGTH) throw new Error('Invalid community URL: base URL is too long');
  return out;
}

/** community::canonical_room: lower case, [-0-9_a-z], 1 to 64 characters */
export function canonicalRoom(room: string): string {
  const r = room.replace(/[A-Z]/g, c => c.toLowerCase());
  if (r.length > ROOM_MAX_LENGTH) throw new Error('Invalid community room: room token is too long');
  if (!r) throw new Error('Invalid community room: room token cannot be empty');
  if (/[^-0-9_a-z]/.test(r)) throw new Error('Invalid community URL: room token contains invalid characters');
  return r;
}

const B32Z = 'ybndrfg8ejkmcpqxot1uwisza345h769';

/** decode_pubkey: 64 hex digits, base64 (43 or 44 with '='), or base32z (52) */
export function decodeServerPubkey(pk: string): Uint8Array {
  if (pk.length === 64 && /^[0-9a-fA-F]+$/.test(pk)) return fromHex(pk.toLowerCase());
  if ((pk.length === 43 || (pk.length === 44 && pk.endsWith('='))) && /^[A-Za-z0-9+/]+=?$/.test(pk)) {
    const b = fromBase64(pk.replace(/=$/, '') + '=');
    if (b.length === 32) return b;
  }
  if (pk.length === 52 && [...pk].every(c => B32Z.includes(c))) {
    const out = new Uint8Array(32);
    let acc = 0;
    let bits = 0;
    let n = 0;
    for (const c of pk) {
      acc = (acc << 5) | B32Z.indexOf(c);
      bits += 5;
      if (bits >= 8) {
        bits -= 8;
        if (n < 32) out[n++] = (acc >> bits) & 0xff;
      }
      acc &= (1 << bits) - 1;
    }
    if (n === 32) return out;
  }
  throw new Error('Invalid encoded pubkey: expected hex, base32z or base64');
}

/**
 * A community's address from its URL: `https://host/room?public_key=…` (or `/r/room`, like
 * libsession's parse_partial_url). Without a protocol it is http:// (session-desktop prefixify).
 */
export function parseCommunityUrl(input: string): CommunityAddress {
  let url = input.trim();
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
  const at = url.lastIndexOf(QS_PUBKEY);
  if (at < 0) throw new Error('This link has no public key of the community server (…?public_key=…)');
  const pubkey = toHex(decodeServerPubkey(url.slice(at + QS_PUBKEY.length)));
  url = url.slice(0, at);
  let room = '';
  const r = url.lastIndexOf('/r/');
  if (r >= 0 && r > url.indexOf('://') + 2) {
    room = url.slice(r + 3);
    url = url.slice(0, r);
  } else {
    const s = url.lastIndexOf('/');
    if (s > url.indexOf('://') + 2) {
      room = url.slice(s + 1);
      url = url.slice(0, s);
    }
  }
  canonicalRoom(room);
  return { base: canonicalBaseUrl(url), room, pubkey };
}

/** community::full_url */
export function communityUrl(a: Pick<CommunityAddress, 'base' | 'room' | 'pubkey'>): string {
  return `${a.base}/${a.room}${QS_PUBKEY}${a.pubkey}`;
}

/**
 * The conversation ID of a room (session-desktop getOpenGroupV2ConversationId): its base URL and
 * token. Session's own server always as https://open.getsession.org.
 */
export function communityId(base: string, room: string): string {
  return `${sameServer(base, SESSION_SOGS.base) ? SESSION_SOGS.base : base}/${room}`;
}

export function isCommunityId(id: string): boolean {
  return /^https?:\/\//.test(id);
}

/** someone as a community server knows them: 15 (or 25) and a blinded key */
export function isBlindedId(id: string): boolean {
  return /^(15|25)[0-9a-f]{64}$/.test(id);
}

/** session-desktop isSessionRunOpenGroup / attemptConnectionV2OneAtATime: http, https or the IP of Session's server */
export function sameServer(a: string, b: string): boolean {
  const norm = (u: string) => (u === SESSION_SOGS.base || SESSION_SOGS.aliases.includes(u) ? SESSION_SOGS.base : u);
  return norm(a) === norm(b);
}

// ------------------------------------------------------------------------------- message payloads

/** encode_for_community (without Session Pro): the Content, padded */
export function encodeCommunityMessage(content: Uint8Array): Uint8Array {
  return padMessage(content);
}

/**
 * Whether a payload is an Envelope (what communities are moving to) rather than a padded
 * Content: libsession tries to parse it as one, which only works with its required type (1) and
 * timestamp (5) fields as numbers, and no field 0 (padding has one).
 */
function isEnvelope(data: Uint8Array): boolean {
  const wire = topLevelWireTypes(data);
  return !!wire && wire.get(1) === 0 && wire.get(5) === 0;
}

function topLevelWireTypes(bytes: Uint8Array): Map<number, number> | null {
  const out = new Map<number, number>();
  let i = 0;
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
    const type = key % 8;
    if (field < 1) return null;
    if (type === 0) {
      if (varint() === null) return null;
    } else if (type === 1) i += 8;
    else if (type === 2) {
      const len = varint();
      if (len === null || len > bytes.length - i) return null;
      i += len;
    } else if (type === 5) i += 4;
    else return null;
    if (i > bytes.length) return null;
    if (!out.has(field)) out.set(field, type);
  }
  return out;
}

/** decode_for_community: the Content of a posted message (from an Envelope, or padded). */
export function decodeCommunityMessage(data: Uint8Array): { content: SessionProtos.Content; contentBytes: Uint8Array; envelope: boolean } {
  let plain = data;
  let envelope = false;
  if (isEnvelope(data)) {
    const env = SessionProtos.Envelope.decode(data);
    plain = env.content ?? new Uint8Array(0);
    envelope = true;
  }
  const contentBytes = unpadMessage(plain);
  return { content: SessionProtos.Content.decode(contentBytes), contentBytes: contentBytes.slice(), envelope };
}

/**
 * encode_for_community_inbox (without Session Pro): a message to someone met in a community, by
 * their blinded ID: the padded Content, encrypted for them (core/blinding.ts).
 */
export function encodeCommunityInbox(id: Identity, serverPubkey: string, recipientBlindedId: string, content: Uint8Array): Uint8Array {
  return encryptForBlindedRecipient(id.edSk, fromHex(serverPubkey), fromHex(recipientBlindedId), padMessage(content));
}

/**
 * A message of our community inbox (or outbox): its Content (session-desktop
 * decryptWithSessionBlindingProtocol, then decode_for_community) and the Account ID of its sender.
 */
export function decodeCommunityInbox(id: Identity, serverPubkey: string, senderBlindedId: string, recipientBlindedId: string, data: Uint8Array) {
  const { plaintext, senderSessionId } = decryptFromBlindedRecipient(id.edSk, fromHex(serverPubkey), fromHex(senderBlindedId), fromHex(recipientBlindedId), data);
  return { ...decodeCommunityMessage(plaintext), senderSessionId };
}

/** A posted message's signature, by its sender's blinded key (15 or 25 IDs: plain Ed25519). */
export function verifyCommunityMessage(sender: string, data: Uint8Array, signature: Uint8Array): boolean {
  if (!/^(15|25)[0-9a-f]{64}$/.test(sender) || signature.length !== 64) return false;
  try {
    return sodium().crypto_sign_verify_detached(signature, data, fromHex(sender.slice(2)));
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------------- authenticated requests

/**
 * X-SOGS-* headers (session-desktop getOpenGroupHeaders): our blinded ID, and a blinded signature
 * of SERVER_PUBKEY || NONCE || TIMESTAMP || METHOD || PATH || BLAKE2b-512(BODY).
 */
export function sogsHeaders(
  id: Identity,
  serverPubkey: string,
  req: { method: string; path: string; body?: Uint8Array | string | null },
  nowSeconds: number,
  nonce: Uint8Array = sodium().randombytes_buf(16)
): Record<string, string> {
  const spk = fromHex(serverPubkey);
  const parts = [spk, nonce, utf8(String(nowSeconds)), utf8(req.method), utf8(req.path)];
  if (req.body && req.body.length) parts.push(sodium().crypto_generichash(64, typeof req.body === 'string' ? utf8(req.body) : req.body, null));
  return {
    'X-SOGS-Pubkey': blind15Id(id.edSk, spk),
    'X-SOGS-Timestamp': String(nowSeconds),
    'X-SOGS-Nonce': toBase64(nonce),
    'X-SOGS-Signature': toBase64(blind15Sign(id.edSk, spk, concat(...parts))),
  };
}

/** The body of a post: the payload, signed (session-desktop OpenGroupMessageV2.toJson) */
export function signedPost(id: Identity, serverPubkey: string, payload: Uint8Array, sentAtMs: number, files: Array<string> = []) {
  const body: Record<string, unknown> = {
    data: toBase64(payload),
    timestamp: sentAtMs,
    signature: toBase64(blind15Sign(id.edSk, fromHex(serverPubkey), payload)),
  };
  if (files.length) body.files = files;
  return body;
}
