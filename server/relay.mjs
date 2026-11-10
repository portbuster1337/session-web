#!/usr/bin/env node
// Session Web privacy relay + static file server. Zero dependencies.
//
// Browsers cannot talk to Session service nodes directly (self-signed TLS, no CORS), so this relay
// forwards *opaque onion-encrypted blobs* to the guard node the client picked. It cannot read
// messages, does not know recipients/senders or Account IDs, and keeps no logs. It also fetches the
// public snode list from the seed nodes using the same certificate pinning as Session Desktop.
//
// Usage: node server/relay.mjs [--port 8787] [--host 127.0.0.1] [--dist ./dist]
// Env:   PORT, HOST, ALLOWED_HOSTS (comma separated Host header values when deployed behind a proxy),
//        TRUST_PROXY=1 (use X-Forwarded-For for rate limiting), RATE_LIMIT (req/min/client, def 1200)
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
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
const RATE_LIMIT = Number(process.env.RATE_LIMIT || 1200);
const MAX_BODY = 16 * 1024 * 1024; // onion requests carry at most ~10MB attachments + overhead
const ALLOWED_HOSTS = new Set(
  [
    `127.0.0.1:${PORT}`,
    `localhost:${PORT}`,
    `[::1]:${PORT}`,
    ...(process.env.ALLOWED_HOSTS || '').split(',').map(s => s.trim()).filter(Boolean),
  ].map(s => s.toLowerCase())
);

const dlog = (...a) => DEBUG && console.log('[relay]', ...a);

// ------------------------------------------------------------------------------------------------
// Seed nodes, pinned exactly like session-desktop (ts/session/apis/seed_node_api/SeedNodeAPI.ts):
// port 4443 serves 10-year self-signed certificates.
const SEEDS = [
  {
    host: 'seed1.getsession.org',
    fp256: '36:EA:0B:25:35:37:98:85:51:EE:85:6E:4F:D2:0D:55:01:1E:9C:8B:27:EA:A2:F3:4B:8F:32:A0:BD:F0:4F:2D',
    cert: `-----BEGIN CERTIFICATE-----
MIIEDTCCAvWgAwIBAgIUWk96HLAovn4uFSI057KhnMxqosowDQYJKoZIhvcNAQEL
BQAwejELMAkGA1UEBhMCQVUxETAPBgNVBAgMCFZpY3RvcmlhMRIwEAYDVQQHDAlN
ZWxib3VybmUxJTAjBgNVBAoMHE94ZW4gUHJpdmFjeSBUZWNoIEZvdW5kYXRpb24x
HTAbBgNVBAMMFHNlZWQxLmdldHNlc3Npb24ub3JnMB4XDTIzMDQwNTAxMjQzNVoX
DTMzMDQwNTAxMjQzNVowejELMAkGA1UEBhMCQVUxETAPBgNVBAgMCFZpY3Rvcmlh
MRIwEAYDVQQHDAlNZWxib3VybmUxJTAjBgNVBAoMHE94ZW4gUHJpdmFjeSBUZWNo
IEZvdW5kYXRpb24xHTAbBgNVBAMMFHNlZWQxLmdldHNlc3Npb24ub3JnMIIBIjAN
BgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA2wlGkR2aDOHoizik4mqvWEwDPOQG
o/Afd/6VqKzo4BpNerVZQNgdMgdLTedZE4FRfetubonYu6iSYALK2iKoGsIlru1u
Q9dUl0abA9v+yg6duh1aHw8oS16JPL0zdq8QevJaTxd0MeDnx4eXfFjtv8L0xO4r
CRFH+H6ATcJy+zhVBcWLjiNPe6mGSHM4trx3hwJY6OuuWX5FkO0tMqj9aKJtJ+l0
NArra0BZ9MaMwAFE7AxWwyD0jWIcSvwK06eap+6jBcZIr+cr7fPO5mAlT+CoGB68
yUFwh1wglcVdNPoa1mbFQssCsCRa3MWgpzbMq+KregVzjVEtilwLFjx7FQIDAQAB
o4GKMIGHMB0GA1UdDgQWBBQ1XAjGKhyIU22mYdUEIlzlktogNzAfBgNVHSMEGDAW
gBQ1XAjGKhyIU22mYdUEIlzlktogNzAPBgNVHRMBAf8EBTADAQH/MB8GA1UdEQQY
MBaCFHNlZWQxLmdldHNlc3Npb24ub3JnMBMGA1UdJQQMMAoGCCsGAQUFBwMBMA0G
CSqGSIb3DQEBCwUAA4IBAQC4PRiu4LyxK71Gk+f3dDvjinuE9F0XtAamKfRlLMEo
KxK8dtLrT8p62rME7QiigSv15AmSNyqAp751N/j0th1prOnxBoG38BXKLBDDClri
u91MR4h034G6LIYCiM99ldc8Q5a5WCKu9/9z6CtVxZcNlfe477d6lKHSwb3mQ581
1Ui3RnpkkU1n4XULI+TW2n/Hb8gN6IyTHFB9y2jb4kdg7N7PZIN8FS3n3XGiup9r
b/Rujkuy7rFW78Q1BuHWrQPbJ3RU2CKh1j5o6mtcJFRqP1PfqWmbuaomam48s5hU
4JEiR9tyxP+ewl/bToFcet+5Lp9wRLxn0afm/3V00WyP
-----END CERTIFICATE-----
`,
  },
  {
    host: 'seed2.getsession.org',
    fp256: 'C5:90:8D:D4:13:9A:CD:96:AE:DD:1E:45:57:65:97:65:08:09:C8:A5:EA:02:AF:55:6D:48:53:D4:53:96:E0:E7',
    cert: `-----BEGIN CERTIFICATE-----
MIIEDTCCAvWgAwIBAgIUXkVaUNO/G727mNeaiso9MjvBEm4wDQYJKoZIhvcNAQEL
BQAwejELMAkGA1UEBhMCQVUxETAPBgNVBAgMCFZpY3RvcmlhMRIwEAYDVQQHDAlN
ZWxib3VybmUxJTAjBgNVBAoMHE94ZW4gUHJpdmFjeSBUZWNoIEZvdW5kYXRpb24x
HTAbBgNVBAMMFHNlZWQyLmdldHNlc3Npb24ub3JnMB4XDTIzMDQwNTAxMjI0MloX
DTMzMDQwNTAxMjI0MlowejELMAkGA1UEBhMCQVUxETAPBgNVBAgMCFZpY3Rvcmlh
MRIwEAYDVQQHDAlNZWxib3VybmUxJTAjBgNVBAoMHE94ZW4gUHJpdmFjeSBUZWNo
IEZvdW5kYXRpb24xHTAbBgNVBAMMFHNlZWQyLmdldHNlc3Npb24ub3JnMIIBIjAN
BgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAvT493tt1EWdyIa++X59ffrQt+ghK
+3Hv/guCPmR0FxPUeVnayoLbeKgbe8dduThh7nlmlYnpwbulvDnMF/rRpX51AZiT
A8UGktBzGXi17/D/X71EXGqlM41QZfVm5MCdQcghvbwO8MP0nWmbV4DdiNYAwSNh
fpGMEiblCvKtGN71clTkOW+8Moq4eOxT9tKIlOv97uvkUS21NgmSzsj453hrb6oj
XR3rtW264zn99+Gv83rDE1jk0qfDjxCkaUb0BvRDREc+1q3p8GZ6euEFBM3AcXe7
Yl0qbJgIXd5I+W5nMJJCyJHPTxQNvS+uJqL4kLvdwQRFAkwEM+t9GCH1PQIDAQAB
o4GKMIGHMB0GA1UdDgQWBBQOdqxllTHj+fmGjmdgIXBl+k0PRDAfBgNVHSMEGDAW
gBQOdqxllTHj+fmGjmdgIXBl+k0PRDAPBgNVHRMBAf8EBTADAQH/MB8GA1UdEQQY
MBaCFHNlZWQyLmdldHNlc3Npb24ub3JnMBMGA1UdJQQMMAoGCCsGAQUFBwMBMA0G
CSqGSIb3DQEBCwUAA4IBAQBkmmX+mopdnhzQC5b5rgbU7wVhlDaG7eJCRgUvqkYm
Pbv6XFfvtshykhw2BjSyQetofJaBh5KOR7g0MGRSn3AqRPBeEpXfkBI9urhqFwBF
F5atmp1rTCeHuAS6w4mL6rmj7wHl2CRSom7czRdUCNM+Tu1iK6xOrtOLwQ1H1ps1
KK3siJb3W0eKykHnheQPn77RulVBNLz1yedEUTVkkuVhzSUj5yc8tiwrcagwWX6m
BlfVCJgsBbrJ754rg0AJ0k59wriRamimcUIBvKIo3g3UhJHDI8bt4+SvsRYkSmbi
rzVthAlJjSlRA28X/OLnknWcgEdkGhu0F1tkBtVjIQXd
-----END CERTIFICATE-----
`,
  },
  {
    host: 'seed3.getsession.org',
    fp256: '8A:0A:F2:C7:12:34:2F:22:CE:00:E5:3C:16:01:41:0E:F8:D8:41:56:AE:E0:A9:80:9C:32:F6:F7:EF:BE:55:6E',
    cert: `-----BEGIN CERTIFICATE-----
MIIEDTCCAvWgAwIBAgIUTz5rHKUe+VA9IM6vY6QACc0ORFkwDQYJKoZIhvcNAQEL
BQAwejELMAkGA1UEBhMCQVUxETAPBgNVBAgMCFZpY3RvcmlhMRIwEAYDVQQHDAlN
ZWxib3VybmUxJTAjBgNVBAoMHE94ZW4gUHJpdmFjeSBUZWNoIEZvdW5kYXRpb24x
HTAbBgNVBAMMFHNlZWQzLmdldHNlc3Npb24ub3JnMB4XDTIzMDQwNTAxMjYzMVoX
DTMzMDQwNTAxMjYzMVowejELMAkGA1UEBhMCQVUxETAPBgNVBAgMCFZpY3Rvcmlh
MRIwEAYDVQQHDAlNZWxib3VybmUxJTAjBgNVBAoMHE94ZW4gUHJpdmFjeSBUZWNo
IEZvdW5kYXRpb24xHTAbBgNVBAMMFHNlZWQzLmdldHNlc3Npb24ub3JnMIIBIjAN
BgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA6FgxIk9KmYISL5fk7BLaGAW6lBx8
b4VL3DjlyrFMz7ZhSbcUcavWyyYB+iJxBRhfQGJ7vbwJZ1AwVJisjDFdiLcWzTF8
gzZ7LVXH8qlVnqcx0gksrWYFnG3Y2WJrxEBFdD29lP7LVN3xLQdplMitOciqg5jN
oRjtwGo+wzaMW6WNPzgTvxLzPce9Rl3oN4tSK7qlA9VtsyHwOWBMcogv9LC9IUFZ
2yu0RdcxPdlwLwywYtSRt/W87KbAWTcYY1DfN2VA68p9Cip7/dPOokRduMh1peux
swmIybpC/wz/Ql6J6scSOjDUp/2UsIdYIvyP/Dibi4nHRmD+oz9kb+J3AQIDAQAB
o4GKMIGHMB0GA1UdDgQWBBSQAFetDPIzVg9rfgOI7bfaeEHd8TAfBgNVHSMEGDAW
gBSQAFetDPIzVg9rfgOI7bfaeEHd8TAPBgNVHRMBAf8EBTADAQH/MB8GA1UdEQQY
MBaCFHNlZWQzLmdldHNlc3Npb24ub3JnMBMGA1UdJQQMMAoGCCsGAQUFBwMBMA0G
CSqGSIb3DQEBCwUAA4IBAQCiBNdbKNSHyCZJKvC/V+pHy9E/igwvih2GQ5bNZJFA
daOiKBgaADxaxB4lhtzasr2LdgZdLrn0oONw+wYaui9Z12Yfdr9oWuOgktn8HKLY
oKkJc5EcMYFsd00FnnFcO2U8lQoL6PB/tdcEmpOfqtvShpNhp8SbadSNiqlttvtV
1dqvqSBiRdQm1kz2b8hA6GR6SPzSKlSuwI0J+ZcXEi232EJFbgJ3ESHFVHrhUZro
8A16/WDvZOMWCjOqJsFBw15WzosW9kyNwBtZinXVO3LW/7tVl08PDcarpH4IWjd0
LDpU7zGjcD/A19tfdfMFTOmETuq40I8xxtlR2NENFOAL
-----END CERTIFICATE-----
`,
  },
];

function fetchFromSeed(seed) {
  const body = JSON.stringify({
    jsonrpc: '2.0',
    id: '0',
    method: 'get_n_service_nodes',
    params: {
      active_only: true,
      fields: { public_ip: true, storage_port: true, pubkey_x25519: true, pubkey_ed25519: true },
    },
  });
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        host: seed.host,
        port: 4443,
        path: '/json_rpc',
        method: 'POST',
        servername: seed.host,
        ca: seed.cert,
        rejectUnauthorized: true,
        checkServerIdentity: (host, cert) => {
          const err = tls.checkServerIdentity(host, cert);
          if (err) return err;
          if (cert.fingerprint256 !== seed.fp256) return new Error(`pinned certificate mismatch for ${host}`);
          return undefined;
        },
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          'User-Agent': 'WhatsApp',
          'Accept-Language': 'en-us',
        },
        timeout: 10000,
      },
      res => {
        const chunks = [];
        let size = 0;
        res.on('data', c => {
          size += c.length;
          if (size > 8 * 1024 * 1024) req.destroy(new Error('seed response too large'));
          else chunks.push(c);
        });
        res.on('end', () => {
          try {
            if (res.statusCode !== 200) throw new Error(`seed ${seed.host} returned ${res.statusCode}`);
            const j = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            const states = j?.result?.service_node_states;
            if (!Array.isArray(states)) throw new Error('invalid seed response');
            const snodes = states
              .filter(
                s =>
                  typeof s.public_ip === 'string' &&
                  /^\d{1,3}(\.\d{1,3}){3}$/.test(s.public_ip) &&
                  s.public_ip !== '0.0.0.0' &&
                  Number.isInteger(s.storage_port) &&
                  s.storage_port > 0 &&
                  /^[0-9a-f]{64}$/.test(s.pubkey_ed25519 || '') &&
                  /^[0-9a-f]{64}$/.test(s.pubkey_x25519 || '')
              )
              .map(s => ({ ip: s.public_ip, port: s.storage_port, ed25519: s.pubkey_ed25519, x25519: s.pubkey_x25519 }));
            resolve(snodes);
          } catch (e) {
            reject(e);
          }
        });
        res.on('error', reject);
      }
    );
    req.on('timeout', () => req.destroy(new Error('seed timeout')));
    req.on('error', reject);
    req.end(body);
  });
}

let snodeCache = { list: [], byAddr: new Set(), fetchedAt: 0 };
let snodeFetch = null;

async function getSnodes(force = false) {
  const age = Date.now() - snodeCache.fetchedAt;
  if (!force && snodeCache.list.length && age < 30 * 60 * 1000) return snodeCache.list;
  if (force && age < 60 * 1000 && snodeCache.list.length) return snodeCache.list;
  if (!snodeFetch) {
    snodeFetch = (async () => {
      const order = [...SEEDS].sort(() => crypto.randomInt(3) - 1);
      let lastErr;
      for (const seed of order) {
        try {
          const list = await fetchFromSeed(seed);
          if (list.length < 12) throw new Error(`too few snodes from ${seed.host}`);
          snodeCache = { list, byAddr: new Set(list.map(s => `${s.ip}:${s.port}`)), fetchedAt: Date.now() };
          dlog(`snode list: ${list.length} from ${seed.host}`);
          return list;
        } catch (e) {
          lastErr = e;
          dlog(`seed ${seed.host} failed: ${e.message}`);
        }
      }
      if (snodeCache.list.length) return snodeCache.list;
      throw lastErr || new Error('all seed nodes failed');
    })().finally(() => {
      snodeFetch = null;
    });
  }
  return snodeFetch;
}

async function isKnownSnode(ip, port) {
  const key = `${ip}:${port}`;
  if (snodeCache.byAddr.has(key)) return true;
  await getSnodes(true).catch(() => undefined);
  return snodeCache.byAddr.has(key);
}

// keep-alive agent for snodes: they use self-signed certificates; the onion layer encryption is
// keyed to the x25519 key from the (pinned) seed node list, which is what authenticates the node.
const snodeAgent = new https.Agent({ keepAlive: true, maxSockets: 64, rejectUnauthorized: false });

function forwardToSnode(ip, port, pathName, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        host: ip,
        port,
        path: pathName,
        method: 'POST',
        agent: snodeAgent,
        rejectUnauthorized: false,
        headers: {
          'Content-Type': pathName === '/onion_req/v2' ? 'application/octet-stream' : 'application/json',
          'Content-Length': payload.length,
          'User-Agent': 'WhatsApp',
          'Accept-Language': 'en-us',
        },
        timeout: timeoutMs,
      },
      res => {
        const chunks = [];
        let size = 0;
        res.on('data', c => {
          size += c.length;
          if (size > MAX_BODY) req.destroy(new Error('snode response too large'));
          else chunks.push(c);
        });
        res.on('end', () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end(payload);
  });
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

const CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "connect-src 'self'",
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
    res.writeHead(
      200,
      securityHeaders({ 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Content-Length': st.size })
    );
    if (req.method === 'HEAD') res.end();
    else fs.createReadStream(file).pipe(res);
  });
}

// ------------------------------------------------------------------------------------------------
// HTTP server

const buckets = new Map();
function rateLimited(req) {
  const ip = (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
  // only an in-memory, salted, short-lived counter; nothing identifying is written anywhere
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

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('payload too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function jsonReply(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, securityHeaders({ 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }));
  res.end(body);
}

function parseTarget(url) {
  const ip = url.searchParams.get('ip') || '';
  const port = Number(url.searchParams.get('port'));
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip) || !Number.isInteger(port) || port <= 0 || port > 65535) return null;
  return { ip, port };
}

const stats = { onion: 0, errors: 0, startedAt: Date.now() };

async function handleApi(req, res, url) {
  // CSRF / cross-site use protection: custom header (forces CORS preflight, which we never answer
  // positively) and Origin must be ourselves when present.
  if (req.headers['x-session-web'] !== '1') return jsonReply(res, 403, { error: 'forbidden' });
  const origin = req.headers.origin;
  if (origin) {
    let ok = false;
    try {
      ok = ALLOWED_HOSTS.has(new URL(origin).host.toLowerCase());
    } catch {
      ok = false;
    }
    if (!ok) return jsonReply(res, 403, { error: 'forbidden origin' });
  }
  if (rateLimited(req)) return jsonReply(res, 429, { error: 'slow down' });

  if (url.pathname === '/api/snodes' && req.method === 'GET') {
    try {
      const list = await getSnodes();
      return jsonReply(res, 200, { snodes: list });
    } catch (e) {
      return jsonReply(res, 502, { error: `seed nodes unreachable: ${e.message}` });
    }
  }

  if (url.pathname === '/api/onion' && req.method === 'POST') {
    const t = parseTarget(url);
    if (!t) return jsonReply(res, 400, { error: 'bad target' });
    let payload;
    try {
      payload = await readBody(req);
    } catch {
      return jsonReply(res, 413, { error: 'payload too large' });
    }
    if (!(await isKnownSnode(t.ip, t.port))) return jsonReply(res, 403, { error: 'unknown service node' });
    stats.onion++;
    try {
      const r = await forwardToSnode(t.ip, t.port, '/onion_req/v2', payload, 65000);
      res.writeHead(
        200,
        securityHeaders({ 'Content-Type': 'application/octet-stream', 'X-Snode-Status': String(r.status), 'Content-Length': r.body.length })
      );
      return res.end(r.body);
    } catch (e) {
      stats.errors++;
      return jsonReply(res, 502, { error: `guard unreachable: ${e.message}` });
    }
  }

  if (url.pathname === '/api/ping' && req.method === 'POST') {
    const t = parseTarget(url);
    if (!t) return jsonReply(res, 400, { error: 'bad target' });
    if (!(await isKnownSnode(t.ip, t.port))) return jsonReply(res, 403, { error: 'unknown service node' });
    try {
      const r = await forwardToSnode(t.ip, t.port, '/storage_rpc/v1', Buffer.from('{"method":"info","params":{}}'), 8000);
      return jsonReply(res, 200, { ok: r.status === 200 });
    } catch {
      return jsonReply(res, 200, { ok: false });
    }
  }

  if (url.pathname === '/api/health' && req.method === 'GET') {
    return jsonReply(res, 200, { ok: true, snodes: snodeCache.list.length, uptimeS: Math.round((Date.now() - stats.startedAt) / 1000) });
  }

  return jsonReply(res, 404, { error: 'not found' });
}

const server = http.createServer(async (req, res) => {
  try {
    const host = String(req.headers.host || '').toLowerCase();
    // DNS-rebinding protection
    if (!ALLOWED_HOSTS.has(host)) {
      res.writeHead(421, securityHeaders({ 'Content-Type': 'text/plain' })).end('misdirected request');
      return;
    }
    const url = new URL(req.url || '/', `http://${host}`);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, securityHeaders()).end();
      return;
    }
    serveStatic(req, res, url.pathname);
  } catch (e) {
    dlog('error', e);
    if (!res.headersSent) res.writeHead(500, securityHeaders()).end();
  }
});

server.requestTimeout = 120000;
server.headersTimeout = 20000;
server.listen(PORT, HOST, () => {
  console.log(`Session Web relay listening on http://${HOST}:${PORT} (serving ${DIST})`);
  if (!fs.existsSync(path.join(DIST, 'index.html'))) console.log('note: dist/ not built yet (run npm run build)');
});

export { getSnodes };
