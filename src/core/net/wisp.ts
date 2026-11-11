// Wisp (https://github.com/MercuryWorkshop/wisp-protocol), version 1: many TCP streams over one
// WebSocket to a relay. The relay only sees which host:port a stream goes to and the (TLS
// encrypted) bytes; it is the relay of choice for a browser page that has no server of its own.
import type { ByteStream } from './tls';
import { TransportError } from './types';

const CONNECT = 0x01;
const DATA = 0x02;
const CONTINUE = 0x03;
const CLOSE = 0x04;
const TCP = 0x01;
/** the largest DATA payload sent at once */
const MAX_DATA = 16 * 1024;

const CLOSE_REASONS: Record<number, string> = {
  0x01: 'closed',
  0x03: 'network error',
  0x41: 'invalid destination',
  0x42: 'unreachable host',
  0x43: 'connection timed out',
  0x44: 'connection refused',
  0x47: 'transfer timed out',
  0x48: 'destination blocked by the relay',
  0x49: 'throttled by the relay',
};

/** A stream the relay closed (or could not open); `reason` is the Wisp close reason. */
export class WispStreamError extends TransportError {
  constructor(readonly reason: number) {
    super(`relay: ${CLOSE_REASONS[reason] ?? `stream closed (0x${reason.toString(16)})`}`);
  }
  /** the relay itself refuses (blocked, throttled): another relay may work */
  get isRelayRefusal() {
    return this.reason === 0x48 || this.reason === 0x49;
  }
}

function packet(type: number, stream: number, payload: Uint8Array): Uint8Array {
  const p = new Uint8Array(5 + payload.length);
  p[0] = type;
  new DataView(p.buffer).setUint32(1, stream, true);
  p.set(payload, 5);
  return p;
}

class Stream implements ByteStream {
  private queue: Array<Uint8Array> = [];
  private waiting: ((v: Uint8Array | null) => void) | null = null;
  private failed: Error | null = null;
  private ended = false;
  private credit: number;
  private creditWaiters: Array<() => void> = [];

  constructor(
    private readonly wisp: WispClient,
    readonly id: number,
    credit: number
  ) {
    this.credit = credit;
  }

  /** @internal */
  receive(data: Uint8Array) {
    if (this.waiting) {
      const w = this.waiting;
      this.waiting = null;
      w(data);
    } else this.queue.push(data);
  }

  /** @internal */
  setCredit(n: number) {
    this.credit = n;
    for (const w of this.creditWaiters.splice(0)) w();
  }

  /** @internal the relay closed the stream */
  closedBy(reason: number | Error) {
    if (this.ended) return;
    this.ended = true;
    if (reason instanceof Error) this.failed = reason;
    else if (reason !== 0x02) this.failed = new WispStreamError(reason);
    for (const w of this.creditWaiters.splice(0)) w();
    if (this.waiting) {
      const w = this.waiting;
      this.waiting = null;
      // pending data was delivered before; an error ends the stream
      w(null);
    }
  }

  async read(): Promise<Uint8Array | null> {
    if (this.queue.length) return this.queue.shift()!;
    if (this.ended) {
      if (this.failed) throw this.failed;
      return null;
    }
    const v = await new Promise<Uint8Array | null>(resolve => (this.waiting = resolve));
    if (v === null && this.failed) throw this.failed;
    return v;
  }

  async write(data: Uint8Array): Promise<void> {
    for (let i = 0; i < data.length; i += MAX_DATA) {
      while (this.credit <= 0 && !this.ended) await new Promise<void>(r => this.creditWaiters.push(r));
      if (this.ended) throw this.failed ?? new TransportError('stream closed');
      this.credit--;
      this.wisp.send(packet(DATA, this.id, data.subarray(i, i + MAX_DATA)));
    }
  }

  close() {
    if (this.ended) return;
    this.ended = true;
    this.wisp.send(packet(CLOSE, this.id, new Uint8Array([0x02])));
    this.wisp.forget(this.id);
    for (const w of this.creditWaiters.splice(0)) w();
    if (this.waiting) {
      const w = this.waiting;
      this.waiting = null;
      w(null);
    }
  }
}

export class WispClient {
  private ws: WebSocket | null = null;
  private opening: Promise<void> | null = null;
  private streams = new Map<number, Stream>();
  private initialCredit = 0;
  private nextId = 1 + Math.floor(Math.random() * 0x7fffffff);

  constructor(readonly url: string) {}

  get isOpen() {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN && this.initialCredit > 0;
  }

  /** Opens the WebSocket and waits for the relay to be ready (its first CONTINUE). */
  connect(timeoutMs = 10_000): Promise<void> {
    if (this.isOpen) return Promise.resolve();
    if (this.opening) return this.opening;
    this.opening = new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (msg: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          ws.close();
        } catch {
          /* already closed */
        }
        reject(new TransportError(`relay ${this.url}: ${msg}`));
      };
      const timer = setTimeout(() => fail('no answer'), timeoutMs);
      let ws: WebSocket;
      try {
        ws = new WebSocket(this.url);
      } catch (e) {
        clearTimeout(timer);
        reject(new TransportError(`relay ${this.url}: ${(e as Error).message}`));
        return;
      }
      ws.binaryType = 'arraybuffer';
      ws.onmessage = ev => {
        if (!(ev.data instanceof ArrayBuffer) || ev.data.byteLength < 5) return;
        const b = new Uint8Array(ev.data);
        const type = b[0];
        const id = new DataView(ev.data).getUint32(1, true);
        const payload = b.subarray(5);
        if (id === 0) {
          if (type === CONTINUE && payload.length >= 4) {
            this.initialCredit = new DataView(ev.data).getUint32(5, true) || 1;
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              this.ws = ws;
              resolve();
            }
          } else if (type === CLOSE) fail(`refused (0x${(payload[0] ?? 0).toString(16)})`);
          return;
        }
        const s = this.streams.get(id);
        if (!s) return;
        if (type === DATA) s.receive(payload.slice());
        else if (type === CONTINUE && payload.length >= 4) s.setCredit(new DataView(ev.data).getUint32(5, true));
        else if (type === CLOSE) {
          this.streams.delete(id);
          s.closedBy(payload[0] ?? 0x01);
        }
      };
      ws.onerror = () => fail('could not connect');
      ws.onclose = () => {
        fail('connection closed');
        if (this.ws === ws) this.dropAll();
      };
    }).finally(() => {
      this.opening = null;
    });
    return this.opening;
  }

  /** A TCP stream to host:port through the relay. */
  async open(host: string, port: number): Promise<ByteStream> {
    await this.connect();
    const id = this.nextId;
    this.nextId = (this.nextId % 0xfffffffe) + 1;
    const s = new Stream(this, id, this.initialCredit);
    this.streams.set(id, s);
    const name = new TextEncoder().encode(host);
    const payload = new Uint8Array(3 + name.length);
    payload[0] = TCP;
    new DataView(payload.buffer).setUint16(1, port, true);
    payload.set(name, 3);
    this.send(packet(CONNECT, id, payload));
    return s;
  }

  /** @internal */
  send(p: Uint8Array) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) throw new TransportError(`relay ${this.url}: not connected`);
    this.ws.send(p);
  }

  /** @internal */
  forget(id: number) {
    this.streams.delete(id);
  }

  private dropAll() {
    this.ws = null;
    this.initialCredit = 0;
    for (const s of this.streams.values()) s.closedBy(new TransportError(`relay ${this.url}: connection lost`));
    this.streams.clear();
  }

  close() {
    const ws = this.ws;
    this.dropAll();
    try {
      ws?.close();
    } catch {
      /* already closed */
    }
  }
}
