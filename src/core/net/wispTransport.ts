// How the browser reaches Session's network when the page has no server of its own: HTTPS requests
// to service nodes and seed nodes, with TLS done here (tls.ts), over TCP streams through a Wisp relay
// (wisp.ts). A relay only sees which node a connection goes to and encrypted bytes.
//
// Relays are tried in order: the first one that answers is used until it fails. Requests to the same
// node reuse their connection (HTTP/1.1 keep-alive).
import { Snode, Transport, TransportError } from './types';
import { TlsConnection, TlsOptions, tlsConnect } from './tls';
import { WispClient, WispStreamError } from './wisp';

/** Public Wisp relays: Wasmer's (wisp-server.wasmer.app), then AnuraOS's (anura.pro) if it is down. */
export const DEFAULT_RELAYS = ['wss://wisp-server.wasmer.app/', 'wss://anura.pro/'];

/** The relay of a Session Web served by server/relay.mjs on this computer (same origin). */
export function sameOriginRelay(loc: { protocol: string; host: string; pathname: string }): string {
  const base = loc.pathname.replace(/[^/]*$/, '');
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}${base}wisp/`;
}

/** wss://… anywhere, or ws://… only to this computer */
export function validRelayUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol === 'wss:') return !!u.hostname;
    if (u.protocol === 'ws:') return ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
    return false;
  } catch {
    return false;
  }
}

/** Wisp endpoints end with a slash */
export function normalizeRelayUrl(url: string): string {
  const u = new URL(url.trim());
  if (!u.pathname.endsWith('/')) u.pathname += '/';
  return u.toString();
}

/**
 * Seed nodes, certificates pinned like session-desktop (SeedNodeAPI): the SHA-256 of the certificate
 * on port 4443. The IPv4 addresses are for relays that cannot resolve names; the pin still decides.
 */
const SEEDS: Record<string, { sha256: string; ipv4: string }> = {
  'seed1.getsession.org': { sha256: '36ea0b253537988551ee856e4fd20d55011e9c8b27eaa2f34b8f32a0bdf04f2d', ipv4: '157.90.192.70' },
  'seed2.getsession.org': { sha256: 'c5908dd4139acd96aedd1e45576597650809c8a5ea02af556d4853d45396e0e7', ipv4: '37.27.236.229' },
  'seed3.getsession.org': { sha256: '8a0af2c712342f22ce00e53c1601410ef8d84156aee0a9809c32f6f7efbe556e', ipv4: '185.150.191.51' },
};

type Reply = { status: number; body: Uint8Array };
type Conn = { tls: TlsConnection; leftover: Uint8Array; idleSince: number };

const enc = new TextEncoder();
const MAX_HEADER = 64 * 1024;
const MAX_BODY = 32 * 1024 * 1024;
const IDLE_MS = 25_000;
const MAX_IDLE_PER_NODE = 4;

class Buf {
  private parts: Array<Uint8Array> = [];
  length = 0;
  push(b: Uint8Array) {
    if (b.length) {
      this.parts.push(b);
      this.length += b.length;
    }
  }
  bytes(): Uint8Array {
    if (this.parts.length === 1) return this.parts[0];
    const out = new Uint8Array(this.length);
    let o = 0;
    for (const p of this.parts) {
      out.set(p, o);
      o += p.length;
    }
    this.parts = this.length ? [out] : [];
    return out;
  }
}

function indexOfCrlfCrlf(b: Uint8Array, from = 0): number {
  for (let i = Math.max(0, from); i + 3 < b.length; i++) if (b[i] === 13 && b[i + 1] === 10 && b[i + 2] === 13 && b[i + 3] === 10) return i;
  return -1;
}

/** Reads one HTTP/1.1 response; returns it and whether the connection can be used again. */
async function readResponse(conn: Conn): Promise<Reply & { keepAlive: boolean }> {
  const buf = new Buf();
  buf.push(conn.leftover);
  conn.leftover = new Uint8Array(0);
  const more = async () => {
    const d = await conn.tls.read();
    if (!d) return false;
    buf.push(d);
    return true;
  };
  let headerEnd = indexOfCrlfCrlf(buf.bytes());
  while (headerEnd < 0) {
    if (buf.length > MAX_HEADER) throw new TransportError('HTTP response header too large');
    const searched = Math.max(0, buf.length - 3);
    if (!(await more())) throw new TransportError('connection closed before a response');
    headerEnd = indexOfCrlfCrlf(buf.bytes(), searched);
  }
  const all = buf.bytes();
  const head = new TextDecoder().decode(all.subarray(0, headerEnd)).split('\r\n');
  const m = /^HTTP\/1\.([01]) (\d{3})/.exec(head[0]);
  if (!m) throw new TransportError('not an HTTP response');
  const headers = new Map<string, string>();
  for (const line of head.slice(1)) {
    const i = line.indexOf(':');
    if (i > 0) headers.set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim());
  }
  const status = Number(m[2]);
  let keepAlive = m[1] === '1' && (headers.get('connection') ?? '').toLowerCase() !== 'close';
  const rest = new Buf();
  rest.push(all.subarray(headerEnd + 4));
  let body: Uint8Array;
  if ((headers.get('transfer-encoding') ?? '').toLowerCase().includes('chunked')) {
    const out = new Buf();
    let data = rest.bytes();
    let at = 0;
    for (;;) {
      let lineEnd = -1;
      while ((lineEnd = data.indexOf(10, at)) < 0) {
        const d = await conn.tls.read();
        if (!d) throw new TransportError('connection closed in a chunked response');
        rest.push(d);
        data = rest.bytes();
      }
      const size = parseInt(new TextDecoder().decode(data.subarray(at, lineEnd)).split(';')[0].trim(), 16);
      if (!Number.isFinite(size)) throw new TransportError('bad chunked response');
      at = lineEnd + 1;
      while (data.length < at + size + 2) {
        const d = await conn.tls.read();
        if (!d) throw new TransportError('connection closed in a chunked response');
        rest.push(d);
        data = rest.bytes();
      }
      if (size === 0) {
        // (trailers are not used by these servers)
        at += 2;
        break;
      }
      out.push(data.slice(at, at + size));
      if (out.length > MAX_BODY) throw new TransportError('HTTP response too large');
      at += size + 2;
    }
    body = out.bytes();
    conn.leftover = data.slice(at);
  } else if (headers.has('content-length')) {
    const len = Number(headers.get('content-length'));
    if (!Number.isInteger(len) || len < 0 || len > MAX_BODY) throw new TransportError('bad HTTP response length');
    while (rest.length < len) {
      const d = await conn.tls.read();
      if (!d) throw new TransportError('connection closed in the middle of a response');
      rest.push(d);
    }
    const data = rest.bytes();
    body = data.slice(0, len);
    conn.leftover = data.slice(len);
  } else {
    while (await (async () => {
      const d = await conn.tls.read();
      if (!d) return false;
      rest.push(d);
      if (rest.length > MAX_BODY) throw new TransportError('HTTP response too large');
      return true;
    })());
    body = rest.bytes();
    keepAlive = false;
  }
  return { status, body, keepAlive };
}

export type RelayStatus = { relay: string | null; state: 'idle' | 'connecting' | 'connected' | 'failed'; error?: string };

export class WispTransport implements Transport {
  private relays: Array<string>;
  private index = 0;
  private client: WispClient | null = null;
  private connecting: Promise<WispClient> | null = null;
  private idle = new Map<string, Array<Conn>>();
  private sweeper: ReturnType<typeof setInterval> | null = null;
  status: RelayStatus = { relay: null, state: 'idle' };
  onStatus?: (s: RelayStatus) => void;

  constructor(relays: Array<string>) {
    this.relays = relays.length ? [...relays] : [...DEFAULT_RELAYS];
  }

  /** Uses other relays from now on (open connections are closed). */
  setRelays(relays: Array<string>) {
    const next = relays.length ? [...relays] : [...DEFAULT_RELAYS];
    if (next.join('\n') === this.relays.join('\n')) return;
    this.relays = next;
    this.index = 0;
    this.reset();
  }

  get relayList(): Array<string> {
    return [...this.relays];
  }

  close() {
    this.reset();
    if (this.sweeper) clearInterval(this.sweeper);
    this.sweeper = null;
  }

  private reset() {
    for (const list of this.idle.values()) for (const c of list) c.tls.close();
    this.idle.clear();
    this.client?.close();
    this.client = null;
    this.connecting = null;
    this.setStatus({ relay: null, state: 'idle' });
  }

  private setStatus(s: RelayStatus) {
    this.status = s;
    this.onStatus?.(s);
  }

  /** The relay in use: the first one in the list that answers. */
  private relay(): Promise<WispClient> {
    if (this.client?.isOpen) return Promise.resolve(this.client);
    if (this.connecting) return this.connecting;
    this.connecting = (async () => {
      let lastErr: unknown;
      for (let tried = 0; tried < this.relays.length; tried++) {
        const url = this.relays[(this.index + tried) % this.relays.length];
        const c = new WispClient(url);
        this.setStatus({ relay: url, state: 'connecting' });
        try {
          await c.connect();
          this.index = (this.index + tried) % this.relays.length;
          this.client = c;
          this.setStatus({ relay: url, state: 'connected' });
          return c;
        } catch (e) {
          lastErr = e;
          c.close();
        }
      }
      const msg = lastErr instanceof Error ? lastErr.message : 'no relay answered';
      this.setStatus({ relay: null, state: 'failed', error: msg });
      // start again with the preferred relay next time
      this.index = 0;
      throw new TransportError(this.relays.length > 1 ? `no relay answered (${msg})` : msg);
    })().finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  /** The relay broke (not the node): forget it and use the next one. */
  private relayFailed(c: WispClient) {
    if (this.client !== c) return;
    for (const list of this.idle.values()) for (const conn of list) conn.tls.close();
    this.idle.clear();
    c.close();
    this.client = null;
    this.index = (this.index + 1) % this.relays.length;
    this.setStatus({ relay: null, state: 'idle' });
  }

  private takeIdle(key: string): Conn | null {
    const list = this.idle.get(key);
    while (list?.length) {
      const c = list.pop()!;
      if (!c.tls.isClosed && Date.now() - c.idleSince < IDLE_MS) return c;
      c.tls.close();
    }
    return null;
  }

  private putIdle(key: string, c: Conn) {
    const list = this.idle.get(key) ?? [];
    if (list.length >= MAX_IDLE_PER_NODE) {
      c.tls.close();
      return;
    }
    c.idleSince = Date.now();
    list.push(c);
    this.idle.set(key, list);
    if (!this.sweeper) {
      this.sweeper = setInterval(() => {
        const now = Date.now();
        for (const [k, l] of this.idle) {
          const keep = l.filter(x => now - x.idleSince < IDLE_MS && !x.tls.isClosed);
          for (const x of l) if (!keep.includes(x)) x.tls.close();
          if (keep.length) this.idle.set(k, keep);
          else this.idle.delete(k);
        }
      }, 10_000);
      (this.sweeper as { unref?: () => void }).unref?.();
    }
  }

  /** An HTTPS POST to host:port through the relay. */
  private async post(host: string, port: number, path: string, body: Uint8Array, contentType: string, timeoutMs: number, tls: TlsOptions = {}): Promise<Reply> {
    const key = `${host}:${port}`;
    for (let attempt = 0; ; attempt++) {
      const relay = await this.relay();
      let conn = this.takeIdle(key);
      const reused = !!conn;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let timedOut = false;
      try {
        const run = async () => {
          if (!conn) conn = { tls: await tlsConnect(await relay.open(host, port), tls), leftover: new Uint8Array(0), idleSince: 0 };
          const head = enc.encode(
            `POST ${path} HTTP/1.1\r\nHost: ${tls.serverName ?? host}:${port}\r\nContent-Type: ${contentType}\r\nContent-Length: ${body.length}\r\nUser-Agent: WhatsApp\r\nAccept-Language: en-us\r\n\r\n`
          );
          const req = new Uint8Array(head.length + body.length);
          req.set(head);
          req.set(body, head.length);
          await conn.tls.write(req);
          return readResponse(conn);
        };
        const res = await Promise.race([
          run(),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              timedOut = true;
              reject(new TransportError('request timed out'));
            }, timeoutMs);
          }),
        ]);
        clearTimeout(timer);
        if (res.keepAlive && conn) this.putIdle(key, conn);
        else (conn as Conn | null)?.tls.close();
        return { status: res.status, body: res.body };
      } catch (e) {
        clearTimeout(timer);
        (conn as Conn | null)?.tls.close();
        if (e instanceof WispStreamError && e.isRelayRefusal) {
          this.relayFailed(relay);
          if (attempt < this.relays.length) continue;
        } else if (!relay.isOpen) {
          this.relayFailed(relay);
          if (attempt < this.relays.length) continue;
        } else if (reused && !timedOut && attempt === 0) {
          // the node closed the idle connection in the meantime
          continue;
        }
        throw e instanceof TransportError ? e : new TransportError((e as Error).message);
      }
    }
  }

  async seed(host: string, body: Uint8Array, timeoutMs: number): Promise<Reply> {
    const pin = SEEDS[host];
    if (!pin) throw new TransportError(`unknown seed node ${host}`);
    const opts = { serverName: host, pinnedSha256: pin.sha256 };
    try {
      return await this.post(host, 4443, '/json_rpc', body, 'application/json', timeoutMs, opts);
    } catch (e) {
      // some relays cannot resolve names
      if (e instanceof WispStreamError && e.reason === 0x42) return this.post(pin.ipv4, 4443, '/json_rpc', body, 'application/json', timeoutMs, opts);
      throw e;
    }
  }

  onion(guard: Snode, payload: Uint8Array, timeoutMs: number): Promise<Reply> {
    return this.post(guard.ip, guard.port, '/onion_req/v2', payload, 'application/octet-stream', timeoutMs);
  }

  probe(node: Snode, body: Uint8Array, timeoutMs: number): Promise<Reply> {
    return this.post(node.ip, node.port, '/storage_rpc/v1', body, 'application/json', timeoutMs);
  }
}

