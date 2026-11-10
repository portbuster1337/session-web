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

/** Abstraction over how the browser reaches the network (the local privacy relay). */
export interface Transport {
  /** Snode list as obtained from the seed nodes (certificate-pinned) */
  seedSnodes(): Promise<Array<Snode>>;
  /** POST an opaque onion blob to https://guard/onion_req/v2 */
  onion(guard: Snode, payload: Uint8Array, timeoutMs: number): Promise<{ status: number; body: Uint8Array }>;
  /** Liveness check of a candidate guard node (no identifying data) */
  ping(guard: Snode): Promise<boolean>;
}

export class TransportError extends Error {}
