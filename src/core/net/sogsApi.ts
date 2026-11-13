// Requests to community servers (SOGS v3), through onion requests to the server like
// session-desktop's sendJsonViaOnionV4ToSogs / sendBinaryViaOnionV4ToSogs, authenticated with our
// blinded ID (core/sogs.ts sogsHeaders). The exit node of the path reaches the server; the server
// sees neither our IP address nor our Account ID.
import { fromUtf8 } from '../bytes';
import type { Identity } from '../keys';
import { sogsHeaders } from '../sogs';
import type { Network } from './network';
import type { ServerDest } from './onion';

export type SogsServer = { base: string; pubkey: string };

export class SogsError extends Error {
  constructor(
    message: string,
    readonly code: number
  ) {
    super(message);
  }
}

export function serverDest(s: SogsServer): ServerDest {
  const u = new URL(s.base);
  const protocol = u.protocol === 'http:' ? 'http' : 'https';
  return { host: u.hostname, protocol, port: u.port ? Number(u.port) : protocol === 'http' ? 80 : 443, x25519: s.pubkey };
}

export type SogsRequest = {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** with its query string; signed as it is (UTF-8, e.g. an emoji of a reaction), never URL-encoded */
  path: string;
  json?: unknown;
  bytes?: Uint8Array;
  /** without our blinded ID and signature (the list of rooms of a server) */
  anonymous?: boolean;
  timeoutMs?: number;
  attempts?: number;
};

export type SogsResponse = { code: number; body: Uint8Array; json: unknown; headers: Record<string, string> };

export async function sogsRequest(net: Network, id: Identity, server: SogsServer, req: SogsRequest): Promise<SogsResponse> {
  const body = req.json !== undefined ? JSON.stringify(req.json) : (req.bytes ?? null);
  // Each try of the onion request carries the same signature (like session-desktop): a server that
  // got it already refuses it again (nonces are used once), so a post is never made twice. After an
  // error of the server itself, a read is tried once more, signed anew.
  for (let i = 0; ; i++) {
    const headers: Record<string, string> = {};
    if (req.json !== undefined) headers['Content-Type'] = 'application/json';
    else if (req.bytes) headers['Content-Type'] = 'application/octet-stream';
    if (!req.anonymous) Object.assign(headers, sogsHeaders(id, server.pubkey, { method: req.method, path: req.path, body }, Math.floor(net.now() / 1000)));
    const r = await net.serverRequest(serverDest(server), { method: req.method, endpoint: req.path, headers, body }, { timeoutMs: req.timeoutMs ?? 20000, attempts: req.attempts ?? 3, retryServerErrors: false });
    if (r.code >= 500 && req.method === 'GET' && i === 0) continue;
    let json: unknown;
    try {
      json = r.body.length ? JSON.parse(fromUtf8(r.body)) : undefined;
    } catch {
      json = undefined;
    }
    return { code: r.code, body: r.body, json, headers: r.headers };
  }
}

/** A request whose answer must be a success (2xx): its JSON. */
export async function sogsJson<T = unknown>(net: Network, id: Identity, server: SogsServer, req: SogsRequest): Promise<T> {
  const r = await sogsRequest(net, id, server, req);
  if (r.code < 200 || r.code > 299) throw new SogsError(errorText(r), r.code);
  return r.json as T;
}

export type SubRequest = { method: 'GET' | 'POST' | 'PUT' | 'DELETE'; path: string; json?: unknown };
export type SubResponse = { code: number; headers?: Record<string, string>; body: unknown };

/** POST /batch (all at once) or /sequence (in order, stopping at the first failure): one answer per request. */
export async function sogsBatch(net: Network, id: Identity, server: SogsServer, reqs: Array<SubRequest>, kind: 'batch' | 'sequence' = 'batch', timeoutMs = 20000): Promise<Array<SubResponse>> {
  const r = await sogsRequest(net, id, server, { method: 'POST', path: `/${kind}`, json: reqs, timeoutMs });
  if (r.code < 200 || r.code > 299 || !Array.isArray(r.json)) throw new SogsError(errorText(r), r.code);
  return (r.json as Array<SubResponse>).map(x => ({ code: typeof x?.code === 'number' ? x.code : 0, headers: x?.headers, body: x?.body }));
}

function errorText(r: SogsResponse): string {
  let detail = typeof r.json === 'object' && r.json && 'error' in r.json ? String((r.json as { error: unknown }).error) : fromUtf8(r.body.subarray(0, 200)).trim();
  // (an error page says nothing more than its code)
  if (/^<(!doctype|html)/i.test(detail)) detail = '';
  return `community server answered ${r.code}${detail ? `: ${detail}` : ''}`;
}
