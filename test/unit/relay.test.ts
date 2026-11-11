// The relay (server/relay.mjs): a Wisp relay that only passes TCP streams to public service nodes
// and Session's seed nodes, for pages it serves itself or the Codeberg-hosted Session Web.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import crypto from 'node:crypto';

const PORT = 21000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
let relay: ChildProcess;

before(async () => {
  relay = spawn(process.execPath, ['server/relay.mjs', '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise<void>((resolve, reject) => {
    relay.stdout!.on('data', d => String(d).includes('listening') && resolve());
    relay.on('exit', c => reject(new Error(`relay exited ${c}`)));
  });
});

after(() => relay?.kill());

/** the status of a WebSocket upgrade request */
function upgrade(headers: Record<string, string>, path = '/wisp/'): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port: PORT,
      path,
      headers: {
        Host: `127.0.0.1:${PORT}`,
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'),
        ...headers,
      },
    });
    req.on('upgrade', (res, socket) => {
      socket.destroy();
      resolve(res.statusCode ?? 0);
    });
    req.on('response', res => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', reject);
    req.end();
  });
}

/** Opens a Wisp stream and returns how the relay answered: 'open' (no close within a moment) or the close reason. */
async function connectStream(host: string, port: number, kind = 0x01, waitMs = 1500): Promise<'open' | number> {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/wisp/`);
  ws.binaryType = 'arraybuffer';
  try {
    return await new Promise<'open' | number>((resolve, reject) => {
      ws.onerror = () => reject(new Error('websocket failed'));
      ws.onmessage = ev => {
        const b = new Uint8Array(ev.data as ArrayBuffer);
        const id = new DataView(b.buffer).getUint32(1, true);
        if (b[0] === 0x03 && id === 0) {
          const name = new TextEncoder().encode(host);
          const p = new Uint8Array(8 + name.length);
          p[0] = 0x01;
          new DataView(p.buffer).setUint32(1, 7, true);
          p[5] = kind;
          new DataView(p.buffer).setUint16(6, port, true);
          p.set(name, 8);
          ws.send(p);
          setTimeout(() => resolve('open'), waitMs);
        } else if (b[0] === 0x04 && id === 7) resolve(b[5]);
      };
    });
  } finally {
    ws.close();
  }
}

test('a Wisp relay: ready right away, streams only to public service nodes and the seed nodes', async () => {
  const BLOCKED = 0x48;
  for (const [host, port] of [
    ['127.0.0.1', 22021],
    ['10.1.2.3', 22021],
    ['172.16.0.1', 22021],
    ['192.168.1.1', 22021],
    ['169.254.169.254', 80],
    ['100.64.0.1', 22021],
    ['0.0.0.0', 22021],
    ['224.0.0.1', 22021],
    ['01.2.3.4', 22021],
    ['localhost', 8787],
    ['example.com', 443],
    ['seed1.getsession.org', 443],
    ['1.2.3.4', 22],
    ['1.2.3.4', 443],
  ] as const) {
    assert.equal(await connectStream(host, port, 0x01, 400), BLOCKED, `${host}:${port}`);
  }
  assert.equal(await connectStream('1.2.3.4', 22021, 0x02, 400), 0x41, 'TCP only');
  // allowed: whether the connection succeeds depends on the network, but it is not refused
  assert.notEqual(await connectStream('seed1.getsession.org', 4443), BLOCKED);
  assert.notEqual(await connectStream('203.0.114.1', 22021, 0x01, 300), BLOCKED);
});

test('only pages served on this computer and the Codeberg-hosted Session Web may use it', async () => {
  assert.equal(await upgrade({}), 101, 'no Origin: not a web page');
  assert.equal(await upgrade({ Origin: BASE }), 101);
  assert.equal(await upgrade({ Origin: 'http://127.0.0.1:5173' }), 101, 'the Vite dev server');
  assert.equal(await upgrade({ Origin: 'http://localhost:3000' }), 101);
  assert.equal(await upgrade({ Origin: 'https://portbuster.codeberg.page' }), 101);
  assert.equal(await upgrade({ Origin: 'https://evil.example.com' }), 403);
  assert.equal(await upgrade({ Origin: 'http://portbuster.codeberg.page' }), 403);
  assert.equal(await upgrade({ Host: 'evil.example.com' }), 421, 'DNS rebinding protection');
  assert.equal(await upgrade({}, '/other/'), 404);
});

test('it serves the app with a strict Content Security Policy, and has no other endpoints', async () => {
  const r = await fetch(`${BASE}/health`);
  assert.equal(r.status, 200);
  const csp = r.headers.get('content-security-policy') ?? '';
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /connect-src 'self' wss: ws:\/\/127\.0\.0\.1:\* ws:\/\/localhost:\*/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal((await fetch(`${BASE}/api/onion?ip=1.2.3.4&port=22021`, { method: 'POST', body: 'x' })).status, 405, 'the old HTTP API is gone');
  // (fetch does not allow setting Host)
  const status = await new Promise<number>((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: PORT, path: '/', headers: { Host: 'evil.example.com' } }, res => resolve(res.statusCode ?? 0)).on('error', reject);
  });
  assert.equal(status, 421, 'DNS rebinding protection');
});
