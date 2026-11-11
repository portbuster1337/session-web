export type Snode = {
  ip: string;
  port: number;
  ed25519: string;
  x25519: string;
};

export type SnodeJson = {
  ip?: string;
  public_ip?: string;
  port?: number | string;
  storage_port?: number | string;
  pubkey_ed25519?: string;
  pubkey_x25519?: string;
  ed25519?: string;
  x25519?: string;
};

export function parseSnode(j: SnodeJson): Snode | null {
  if (!j || typeof j !== 'object') return null;
  const ip = j.public_ip ?? j.ip;
  const port = Number(j.storage_port ?? j.port);
  const ed = j.pubkey_ed25519 ?? j.ed25519;
  const x = j.pubkey_x25519 ?? j.x25519;
  if (!ip || ip === '0.0.0.0' || !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return null;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  if (!ed || !/^[0-9a-f]{64}$/.test(ed) || !x || !/^[0-9a-f]{64}$/.test(x)) return null;
  return { ip, port, ed25519: ed, x25519: x };
}

/**
 * How the browser reaches the network: the local privacy relay forwards the bytes built here.
 * Every request is built and every reply checked by the client; the relay makes no requests itself.
 */
export interface Transport {
  /** POST a request built by the client to a seed node's /json_rpc (certificate pinned by the relay) */
  seed(host: string, body: Uint8Array, timeoutMs: number): Promise<{ status: number; body: Uint8Array }>;
  /** POST an opaque onion blob to https://guard/onion_req/v2 */
  onion(guard: Snode, payload: Uint8Array, timeoutMs: number): Promise<{ status: number; body: Uint8Array }>;
  /** POST the anonymous `info` request to https://node/storage_rpc/v1 (is a candidate guard reachable?) */
  probe(node: Snode, body: Uint8Array, timeoutMs: number): Promise<{ status: number; body: Uint8Array }>;
}

export class TransportError extends Error {}
