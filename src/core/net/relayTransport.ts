import { Snode, Transport, TransportError, parseSnode } from './types';
import { copyBytes } from '../bytes';

/**
 * Talks to the local privacy relay (server/relay.mjs). The relay only ever sees:
 *  - requests for the public snode list (which it fetches from the pinned seed nodes itself)
 *  - opaque, onion-encrypted blobs and the guard node they go to
 * It never sees message content, recipients, Account IDs or keys.
 */
export class RelayTransport implements Transport {
  constructor(private readonly base: string = '') {}

  private headers(extra: Record<string, string> = {}) {
    // A custom header forces a CORS preflight for any cross-origin page, which the relay rejects,
    // so other websites cannot use the relay.
    return { 'X-Session-Web': '1', ...extra };
  }

  async seedSnodes(): Promise<Array<Snode>> {
    const r = await fetch(`${this.base}/api/snodes`, {
      method: 'GET',
      headers: this.headers(),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!r.ok) throw new TransportError(`relay /api/snodes failed: ${r.status}`);
    const j = await r.json();
    const list = Array.isArray(j?.snodes) ? j.snodes : [];
    return list.map(parseSnode).filter(Boolean) as Array<Snode>;
  }

  async onion(guard: Snode, payload: Uint8Array, timeoutMs: number) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const r = await fetch(
        `${this.base}/api/onion?ip=${encodeURIComponent(guard.ip)}&port=${guard.port}`,
        {
          method: 'POST',
          body: copyBytes(payload),
          headers: this.headers({ 'Content-Type': 'application/octet-stream' }),
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: ctrl.signal,
        }
      );
      const body = new Uint8Array(await r.arrayBuffer());
      const snodeStatus = r.headers.get('X-Snode-Status');
      if (!snodeStatus) {
        throw new TransportError(`relay error ${r.status}: ${new TextDecoder().decode(body).slice(0, 200)}`);
      }
      return { status: Number(snodeStatus), body };
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw new TransportError('onion request timed out');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  async ping(guard: Snode): Promise<boolean> {
    try {
      const r = await fetch(
        `${this.base}/api/ping?ip=${encodeURIComponent(guard.ip)}&port=${guard.port}`,
        {
          method: 'POST',
          headers: this.headers(),
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        }
      );
      if (!r.ok) return false;
      const j = await r.json();
      return j?.ok === true;
    } catch {
      return false;
    }
  }
}
