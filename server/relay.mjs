#!/usr/bin/env node
// Session Web relay + static file server. Zero dependencies.
//
// Session Web works entirely in the browser. Browsers just cannot open TCP connections, so this
// relay speaks Wisp (https://github.com/MercuryWorkshop/wisp-protocol, version 1) on /wisp/: the
// page asks for a TCP stream to a service node or seed node and sends bytes, which the relay passes
// on unchanged. TLS runs in the browser (src/core/net/tls.ts), and inside it Session's onion
// encryption, so the relay sees only which node a stream goes to and encrypted bytes. It makes no
// connections of its own, keeps no logs, and only connects to public IPv4 addresses (ports
// 1024-65535) and Session's seed nodes.
//
// The same page can also use public Wisp relays instead (that is how it runs on Codeberg Pages).
//
// Usage: node server/relay.mjs [--port 8787] [--host 127.0.0.1] [--dist ./dist]
// Env:   PORT, HOST, DIST, ALLOWED_HOSTS (extra Host header values, comma separated, when deployed
//        behind a proxy), ALLOWED_ORIGINS (pages that may use the relay, besides those served on
//        this computer and the Codeberg-hosted Session Web), TRUST_PROXY=1 (X-Forwarded-For for rate limiting),
//        RATE_LIMIT (new streams per minute per client, default 600)
import http from 'node:http';
import net from 'node:net';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function arg(name, def) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}

const PORT = Number(arg('port', process.env.PORT || 8787));
const HOST = arg('host', process.env.HOST || '127.0.0.1');
const DIST = path.resolve(arg('dist', process.env.DIST || path.join(__dirname, '..', 'dist')));
const DEBUG = process.env.DEBUG === '1';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const RATE_LIMIT = Number(process.env.RATE_LIMIT || 600);
const list = v =>
  (v || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`, ...list(process.env.ALLOWED_HOSTS)]);
/** the Codeberg-hosted Session Web may use a relay on the user's own computer */
const ALLOWED_ORIGINS = new Set(['https://portbuster.codeberg.page', ...list(process.env.ALLOWED_ORIGINS)]);

const dlog = (...a) => DEBUG && console.log('[relay]', ...a);

// ------------------------------------------------------------------------------------------------
// Where streams may go

/** Session's seed nodes (session-desktop SeedNodeAPI); the browser pins their certificates */
const SEED_HOSTS = new Set(['seed1.getsession.org', 'seed2.getsession.org', 'seed3.getsession.org']);
const SEED_PORT = 4443;

/** Public unicast IPv4 only, so the relay cannot be used to reach local or private networks. */
function isPublicIPv4(ip) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return false;
  const [a, b, c] = m.slice(1, 4).map(Number);
  if (m.slice(1).some(x => Number(x) > 255 || (x.length > 1 && x.startsWith('0')))) return false;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false; // this network, private, loopback, multicast, reserved
  if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
  if (a === 169 && b === 254) return false; // link local (incl. cloud metadata endpoints)
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}

/** Global unicast IPv6 (2000::/3), excluding documentation and other special ranges. */
function isPublicIPv6(ip) {
  if (net.isIPv6(ip) !== true) return false;
  const first = parseInt(ip.split(':')[0] || '0', 16);
  if ((first & 0xe000) !== 0x2000) return false;
  if (/^2001:0?db8:/i.test(ip) || /^2001:0{0,3}:/i.test(ip) || /^2002:/i.test(ip)) return false;
  return true;
}

function allowedDestination(host, port) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return false;
  if (isPublicIPv4(host)) return true;
  return SEED_HOSTS.has(host) && port === SEED_PORT;
}

const isPublic = (address, family) => (family === 4 ? isPublicIPv4(address) : isPublicIPv6(address));
const blocked = () => Object.assign(new Error('not a public address'), { code: 'EBLOCKED' });

/** resolves seed host names, refusing anything that is not a public address */
function publicLookup(hostname, options, callback) {
  if (options && options.all) {
    dns.lookup(hostname, options, (err, addresses) => {
      if (err) return callback(err);
      const ok = addresses.filter(a => isPublic(a.address, a.family));
      if (!ok.length) return callback(blocked());
      callback(null, ok);
    });
    return;
  }
  dns.lookup(hostname, options, (err, address, family) => {
    if (err) return callback(err);
    if (!isPublic(address, family)) return callback(blocked());
    callback(null, address, family);
  });
}

// ------------------------------------------------------------------------------------------------
// WebSocket (RFC 6455), just what Wisp needs: binary messages, ping/pong, close.

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 1024 * 1024;

class WebSocketConnection {
  constructor(socket, head, onMessage, onClose) {
    this.socket = socket;
    this.onMessage = onMessage;
    this.onClose = onClose;
    this.buf = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
    this.fragments = [];
    this.fragmentsSize = 0;
    this.closed = false;
    socket.setNoDelay(true);
    socket.on('data', d => {
      this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
      this.parse();
    });
    socket.on('error', () => this.terminate());
    socket.on('close', () => this.terminate());
    if (this.buf.length) this.parse();
  }

  parse() {
    while (!this.closed && this.buf.length >= 2) {
      const b0 = this.buf[0];
      const b1 = this.buf[1];
      const opcode = b0 & 0x0f;
      const fin = (b0 & 0x80) !== 0;
      if ((b1 & 0x80) === 0) return this.fail(1002); // client frames must be masked
      let len = b1 & 0x7f;
      let at = 2;
      if (len === 126) {
        if (this.buf.length < 4) return;
        len = this.buf.readUInt16BE(2);
        at = 4;
      } else if (len === 127) {
        if (this.buf.length < 10) return;
        const big = this.buf.readBigUInt64BE(2);
        if (big > BigInt(MAX_MESSAGE)) return this.fail(1009);
        len = Number(big);
        at = 10;
      }
      if (len > MAX_MESSAGE) return this.fail(1009);
      if (this.buf.length < at + 4 + len) return;
      const mask = this.buf.subarray(at, at + 4);
      const payload = Buffer.from(this.buf.subarray(at + 4, at + 4 + len));
      for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      this.buf = this.buf.subarray(at + 4 + len);
      if (opcode === 0x8) return this.close(1000);
      if (opcode === 0x9) {
        this.sendFrame(0xa, payload);
        continue;
      }
      if (opcode === 0xa) continue;
      if (opcode !== 0x0 && opcode !== 0x2 && opcode !== 0x1) return this.fail(1003);
      this.fragments.push(payload);
      this.fragmentsSize += payload.length;
      if (this.fragmentsSize > MAX_MESSAGE) return this.fail(1009);
      if (fin) {
        const msg = this.fragments.length === 1 ? this.fragments[0] : Buffer.concat(this.fragments);
        this.fragments = [];
        this.fragmentsSize = 0;
        this.onMessage(msg);
      }
    }
  }

  sendFrame(opcode, payload) {
    if (this.closed) return true;
    const len = payload.length;
    const header = len < 126 ? Buffer.from([0x80 | opcode, len]) : len < 65536 ? Buffer.alloc(4) : Buffer.alloc(10);
    if (len >= 126) {
      header[0] = 0x80 | opcode;
      if (len < 65536) {
        header[1] = 126;
        header.writeUInt16BE(len, 2);
      } else {
        header[1] = 127;
        header.writeBigUInt64BE(BigInt(len), 2);
      }
    }
    this.socket.write(header);
    return this.socket.write(payload);
  }

  send(payload) {
    return this.sendFrame(0x2, payload);
  }

  close(code) {
    if (this.closed) return;
    const p = Buffer.alloc(2);
    p.writeUInt16BE(code, 0);
    this.sendFrame(0x8, p);
    this.closed = true;
    this.socket.end();
    this.onClose();
  }

  fail(code) {
    this.close(code);
  }

  terminate() {
    if (this.closed) return;
    this.closed = true;
    this.socket.destroy();
    this.onClose();
  }
}

// ------------------------------------------------------------------------------------------------
// Wisp v1 server

const W_CONNECT = 0x01;
const W_DATA = 0x02;
const W_CONTINUE = 0x03;
const W_CLOSE = 0x04;
const BUFFER = 128;
const MAX_STREAMS = 128;

const closeReason = err => {
  const code = err && err.code;
  if (code === 'EBLOCKED') return 0x48;
  if (code === 'ECONNREFUSED') return 0x44;
  if (code === 'ETIMEDOUT' || code === 'TIMEOUT') return 0x43;
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'EHOSTUNREACH' || code === 'ENETUNREACH') return 0x42;
  return 0x03;
};

function packet(type, stream, payload) {
  const p = Buffer.alloc(5 + payload.length);
  p[0] = type;
  p.writeUInt32LE(stream >>> 0, 1);
  payload.copy(p, 5);
  return p;
}

const u32 = n => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n, 0);
  return b;
};

class WispSession {
  constructor(socket, head, clientIp) {
    this.clientIp = clientIp;
    this.streams = new Map();
    this.ws = new WebSocketConnection(
      socket,
      head,
      m => this.onPacket(m),
      () => this.closeAll()
    );
    this.ws.send(packet(W_CONTINUE, 0, u32(BUFFER)));
  }

  closeStream(id, reason) {
    const s = this.streams.get(id);
    if (!s) return;
    this.streams.delete(id);
    s.socket.destroy();
    this.ws.send(packet(W_CLOSE, id, Buffer.from([reason])));
  }

  closeAll() {
    for (const s of this.streams.values()) s.socket.destroy();
    this.streams.clear();
  }

  onPacket(m) {
    if (m.length < 5) return;
    const type = m[0];
    const id = m.readUInt32LE(1);
    const payload = m.subarray(5);
    if (type === W_CONNECT) return this.connect(id, payload);
    const s = this.streams.get(id);
    if (type === W_DATA && s) {
      const ok = s.socket.write(payload);
      if (++s.received >= BUFFER / 2) {
        s.received = 0;
        const credit = () => this.streams.get(id) === s && this.ws.send(packet(W_CONTINUE, id, u32(BUFFER)));
        if (ok) credit();
        else s.socket.once('drain', credit);
      }
    } else if (type === W_CLOSE && s) {
      this.streams.delete(id);
      s.socket.destroy();
    }
  }

  connect(id, payload) {
    if (id === 0 || this.streams.has(id) || payload.length < 4) return;
    const kind = payload[0];
    const port = payload.readUInt16LE(1);
    const host = payload.subarray(3).toString('utf8').toLowerCase();
    const refuse = reason => this.ws.send(packet(W_CLOSE, id, Buffer.from([reason])));
    if (kind !== 0x01) return refuse(0x41); // TCP only
    if (!allowedDestination(host, port)) return refuse(0x48);
    if (this.streams.size >= MAX_STREAMS || rateLimited(this.clientIp)) return refuse(0x49);
    dlog('stream', id, host, port);
    const socket = net.connect({ host, port, lookup: SEED_HOSTS.has(host) ? publicLookup : undefined, timeout: 15000 });
    const s = { socket, received: 0 };
    this.streams.set(id, s);
    socket.setNoDelay(true);
    socket.on('connect', () => socket.setTimeout(0));
    socket.on('timeout', () => socket.destroy(Object.assign(new Error('timeout'), { code: 'TIMEOUT' })));
    socket.on('data', d => {
      if (this.streams.get(id) !== s) return;
      if (!this.ws.send(packet(W_DATA, id, d))) {
        socket.pause();
        this.ws.socket.once('drain', () => socket.resume());
      }
    });
    socket.on('error', err => {
      dlog('stream error', host, port, err.code);
      if (this.streams.get(id) === s) this.closeStream(id, closeReason(err));
    });
    socket.on('close', () => {
      if (this.streams.get(id) === s) this.closeStream(id, 0x02);
    });
  }
}

// ------------------------------------------------------------------------------------------------
// Static files

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

// the same policy as site/_headers on Codeberg Pages; wss: is for the relays users choose
const CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "connect-src 'self' wss: ws://127.0.0.1:* ws://localhost:*",
  "font-src 'self'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ');

function securityHeaders(extra = {}) {
  return {
    'Content-Security-Policy': CSP,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self), interest-cohort=()',
    // nothing about the user's usage should end up in the browser's HTTP cache
    'Cache-Control': 'no-store',
    ...extra,
  };
}

function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel === '/' || !path.extname(rel)) rel = '/index.html';
  const file = path.resolve(DIST, `.${rel}`);
  if (!file.startsWith(DIST + path.sep)) {
    res.writeHead(403, securityHeaders()).end();
    return;
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, securityHeaders({ 'Content-Type': 'text/plain' })).end('not found');
      return;
    }
    res.writeHead(200, securityHeaders({ 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Content-Length': st.size }));
    if (req.method === 'HEAD') res.end();
    else fs.createReadStream(file).pipe(res);
  });
}

// ------------------------------------------------------------------------------------------------
// HTTP server

const buckets = new Map();
function clientIpOf(req) {
  return (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
}
function rateLimited(ip) {
  // only an in-memory, short-lived counter; nothing is written anywhere
  const now = Date.now();
  let b = buckets.get(ip);
  if (!b || now - b.start > 60000) {
    b = { start: now, n: 0 };
    buckets.set(ip, b);
  }
  b.n++;
  return b.n > RATE_LIMIT;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (now - b.start > 60000) buckets.delete(k);
}, 60000).unref();

function originAllowed(origin, host) {
  if (!origin) return true; // not a web page
  try {
    const o = new URL(origin);
    // its own pages, pages served on this computer (e.g. the Vite dev server), the hosted Session Web
    return o.host.toLowerCase() === host || ['127.0.0.1', 'localhost', '[::1]'].includes(o.hostname) || ALLOWED_ORIGINS.has(o.origin.toLowerCase());
  } catch {
    return false;
  }
}

const server = http.createServer((req, res) => {
  try {
    const host = String(req.headers.host || '').toLowerCase();
    // DNS-rebinding protection
    if (!ALLOWED_HOSTS.has(host)) {
      res.writeHead(421, securityHeaders({ 'Content-Type': 'text/plain' })).end('misdirected request');
      return;
    }
    const url = new URL(req.url || '/', `http://${host}`);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, securityHeaders()).end();
      return;
    }
    if (url.pathname === '/health') {
      res.writeHead(200, securityHeaders({ 'Content-Type': 'text/plain' })).end('ok');
      return;
    }
    serveStatic(req, res, url.pathname);
  } catch (e) {
    dlog('error', e);
    if (!res.headersSent) res.writeHead(500, securityHeaders()).end();
  }
});

server.on('upgrade', (req, socket, head) => {
  const reject = (status, text) => {
    socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  };
  socket.on('error', () => socket.destroy());
  const host = String(req.headers.host || '').toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) return reject(421, 'Misdirected Request');
  const url = new URL(req.url || '/', `http://${host}`);
  if (url.pathname !== '/wisp/') return reject(404, 'Not Found');
  if (!originAllowed(req.headers.origin, host)) return reject(403, 'Forbidden');
  const key = req.headers['sec-websocket-key'];
  if (String(req.headers.upgrade || '').toLowerCase() !== 'websocket' || req.headers['sec-websocket-version'] !== '13' || typeof key !== 'string') {
    return reject(400, 'Bad Request');
  }
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  new WispSession(socket, head, clientIpOf(req));
});

server.requestTimeout = 120000;
server.headersTimeout = 20000;
server.listen(PORT, HOST, () => {
  console.log(`Session Web relay listening on http://${HOST}:${PORT} (serving ${DIST}; Wisp relay at ws://${HOST}:${PORT}/wisp/)`);
  if (!fs.existsSync(path.join(DIST, 'index.html'))) console.log('note: dist/ not built yet (run npm run build)');
});
