// Storage server RPC request builders (signatures as in session-desktop snodeSignatures.ts).
import { fromBase64, fromHex, toBase64, toHex, utf8 } from '../bytes';
import type { Identity } from '../keys';
import { sodium } from '../sodium';

export const NS = {
  Default: 0,
  UserProfile: 2,
  Contacts: 3,
  ConvoInfoVolatile: 4,
  UserGroups: 5,
} as const;

export const TTL = {
  CONTENT: 14 * 24 * 3600 * 1000,
  TYPING: 20 * 1000,
  CONFIG: 30 * 24 * 3600 * 1000,
};

function priority(ns: number) {
  return ns === 0 || ns === 11 ? 10 : 1;
}

/** Same response-size budget split as session-desktop's SnodeNamespace.maxSizeMap */
export function maxSizeMap(namespaces: Array<number>): Map<number, number> {
  const groups: Array<{ p: number; ns: Array<number> }> = [];
  for (const ns of namespaces) {
    const p = priority(ns);
    let g = groups.find(x => x.p === p);
    if (!g) groups.push((g = { p, ns: [] }));
    g.ns.push(ns);
  }
  groups.sort((a, b) => b.p - a.p);
  const lowest = groups.length ? groups[groups.length - 1].p : 1;
  let lastSplit = 1;
  const out = new Map<number, number>();
  for (const g of groups) {
    lastSplit *= (g.p === lowest ? 0 : 1) + g.ns.length;
    for (const ns of g.ns) out.set(ns, -lastSplit);
  }
  return out;
}

export function signRequest(id: Identity, data: string): string {
  return toBase64(sodium().crypto_sign_detached(utf8(data), id.edSk));
}

export function retrieveRequest(
  id: Identity,
  namespace: number,
  lastHash: string,
  now: number,
  maxSize?: number
) {
  const signature = signRequest(id, `retrieve${namespace === 0 ? '' : namespace}${now}`);
  const params: Record<string, unknown> = {
    namespace,
    pubkey: id.sessionId,
    pubkey_ed25519: toHex(id.edPk),
    signature,
    timestamp: now,
    last_hash: lastHash || '',
  };
  if (maxSize !== undefined) params.max_size = maxSize;
  return { method: 'retrieve', params };
}

/** namespace 0 of anyone's swarm is writable without authentication */
export function storeRequest(destination: string, data: Uint8Array, ttlMs: number, now: number) {
  return {
    method: 'store',
    params: { pubkey: destination, timestamp: now, namespace: 0, ttl: ttlMs, data: toBase64(data) },
  };
}

/** Store in one of our own (authenticated) namespaces, e.g. a user config (session-desktop StoreUserConfigSubRequest). */
export function storeOwnRequest(id: Identity, namespace: number, data: Uint8Array, ttlMs: number, now: number) {
  return {
    method: 'store',
    params: {
      pubkey: id.sessionId,
      pubkey_ed25519: toHex(id.edPk),
      namespace,
      ttl: ttlMs,
      timestamp: now,
      data: toBase64(data),
      signature: signRequest(id, `store${namespace === 0 ? '' : namespace}${now}`),
    },
  };
}

export function deleteHashesRequest(id: Identity, hashes: Array<string>) {
  return {
    method: 'delete',
    params: {
      pubkey: id.sessionId,
      pubkey_ed25519: toHex(id.edPk),
      signature: signRequest(id, `delete${hashes.join('')}`),
      messages: hashes,
    },
  };
}

/**
 * Deletes the messages in one namespace of our swarm that were stored before `before` (storage
 * server delete_before). Signed: "delete_before" || namespace (empty for 0) || before.
 */
export function deleteBeforeRequest(id: Identity, namespace: number, before: number) {
  return {
    method: 'delete_before',
    params: {
      pubkey: id.sessionId,
      pubkey_ed25519: toHex(id.edPk),
      signature: signRequest(id, `delete_before${namespace === 0 ? '' : namespace}${before}`),
      before,
      namespace,
    },
  };
}

/**
 * Checks what the swarm members answered to a deletion (like session-desktop forceNetworkDeletion
 * does for delete_all): each one signs (our Account ID || `signed` || the hashes it deleted, sorted),
 * where `signed` is the request's timestamp (delete_all) or its `before` (delete_before).
 */
export function checkSwarmDeletion(sessionId: string, signed: number, body: unknown): { confirmed: number; failed: number; deleted: number } {
  const out = { confirmed: 0, failed: 0, deleted: 0 };
  const swarm = (body as { swarm?: unknown } | null | undefined)?.swarm;
  if (!swarm || typeof swarm !== 'object') return out;
  const all = new Set<string>();
  for (const [node, value] of Object.entries(swarm as Record<string, unknown>)) {
    const r = value as { failed?: boolean; deleted?: unknown; signature?: unknown } | null;
    if (!r || r.failed || typeof r.signature !== 'string' || !/^[0-9a-f]{64}$/i.test(node)) {
      out.failed++;
      continue;
    }
    // one namespace: a list of hashes; all namespaces: { namespace: hashes }
    const deleted = Array.isArray(r.deleted) ? r.deleted : r.deleted && typeof r.deleted === 'object' ? Object.values(r.deleted).flat() : [];
    const hashes = deleted.filter((h): h is string => typeof h === 'string').sort();
    let valid = false;
    try {
      valid = sodium().crypto_sign_verify_detached(fromBase64(r.signature), utf8(`${sessionId}${signed}${hashes.join('')}`), fromHex(node));
    } catch {
      valid = false;
    }
    if (!valid) {
      out.failed++;
      continue;
    }
    out.confirmed++;
    for (const h of hashes) all.add(h);
  }
  out.deleted = all.size;
  return out;
}

/** Shorten (or extend) the expiry of messages in our own swarm ("expire" RPC). */
export function expireRequest(id: Identity, hashes: Array<string>, expiryMs: number, mode: 'shorten' | 'extend' | '' = 'shorten') {
  const params: Record<string, unknown> = {
    pubkey: id.sessionId,
    pubkey_ed25519: toHex(id.edPk),
    signature: signRequest(id, `expire${mode}${expiryMs}${hashes.join('')}`),
    messages: hashes,
    expiry: expiryMs,
  };
  if (mode === 'shorten') params.shorten = true;
  if (mode === 'extend') params.extend = true;
  return { method: 'expire', params };
}

export type RetrievedMessage = {
  hash: string;
  data: string;
  expiration?: number;
  timestamp?: number;
};
