import { copyBytes } from '../bytes';
import { Snode, Transport, TransportError } from './types';

type Reply = { status: number; body: Uint8Array };

/**
 * Talks to the local privacy relay (server/relay.mjs), which only forwards bytes built here:
 *  - onion-encrypted blobs for the guard node picked here
 *  - the anonymous `info` reachability check of a candidate guard
 *  - the request for the public service node list to a seed node (pinned certificate)
 * It never sees message content, recipients, Account IDs or keys, and makes no requests of its own.
 */
export class RelayTransport implements Transport {
  constructor(private readonly base: string = '') {}

  private async post(path: string, body: Uint8Array, contentType: string, statusHeader: string, timeoutMs: number): Promise<Reply> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const r = await fetch(`${this.base}${path}`, {
        method: 'POST',
        body: copyBytes(body),
        // A custom header forces a CORS preflight for any cross-origin page, which the relay rejects,
        // so other websites cannot use the relay.
        headers: { 'X-Session-Web': '1', 'Content-Type': contentType },
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: ctrl.signal,
      });
      const data = new Uint8Array(await r.arrayBuffer());
      const status = r.headers.get(statusHeader);
      if (!status) throw new TransportError(`relay error ${r.status}: ${new TextDecoder().decode(data).slice(0, 200)}`);
      return { status: Number(status), body: data };
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw new TransportError('request timed out');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  seed(host: string, body: Uint8Array, timeoutMs: number): Promise<Reply> {
    return this.post(`/api/seed?host=${encodeURIComponent(host)}`, body, 'application/json', 'X-Seed-Status', timeoutMs);
  }

  onion(guard: Snode, payload: Uint8Array, timeoutMs: number): Promise<Reply> {
    return this.post(`/api/onion?ip=${encodeURIComponent(guard.ip)}&port=${guard.port}`, payload, 'application/octet-stream', 'X-Snode-Status', timeoutMs);
  }

  probe(node: Snode, body: Uint8Array, timeoutMs: number): Promise<Reply> {
    return this.post(`/api/probe?ip=${encodeURIComponent(node.ip)}&port=${node.port}`, body, 'application/json', 'X-Snode-Status', timeoutMs);
  }
}
