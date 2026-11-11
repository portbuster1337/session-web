// The relay only forwards what the browser built, to public service nodes and the pinned seed nodes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';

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

const post = (path: string, body: string, headers: Record<string, string> = { 'X-Session-Web': '1' }) => fetch(`${BASE}${path}`, { method: 'POST', body, headers });

test('the relay makes no requests of its own: no snode list or ping endpoints any more', async () => {
  assert.equal((await fetch(`${BASE}/api/snodes`, { headers: { 'X-Session-Web': '1' } })).status, 404);
  assert.equal((await post('/api/ping?ip=1.2.3.4&port=22021', '')).status, 404);
});

test('only public IPv4 addresses can be reached (no loopback, private, link-local or metadata addresses)', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '01.2.3.4', '1.2.3', 'example.com']) {
    assert.equal((await post(`/api/onion?ip=${ip}&port=22021`, 'x')).status, 400, ip);
    assert.equal((await post(`/api/probe?ip=${ip}&port=22021`, '{"method":"info","params":{}}')).status, 400, ip);
  }
  assert.equal((await post('/api/onion?ip=1.2.3.4&port=22', 'x')).status, 400, 'privileged ports');
});

test('direct requests are limited to the anonymous info request, seed requests to the service node list', async () => {
  assert.equal((await post('/api/probe?ip=1.2.3.4&port=22021', '{"method":"retrieve","params":{"pubkey":"05ab"}}')).status, 400);
  assert.equal((await post('/api/probe?ip=1.2.3.4&port=22021', 'not json')).status, 400);
  assert.equal((await post('/api/seed?host=seed1.getsession.org', '{"method":"get_service_node_status"}')).status, 400);
  assert.equal((await post('/api/seed?host=evil.example.com', '{"method":"get_n_service_nodes"}')).status, 400);
});

test('other websites cannot use the relay', async () => {
  assert.equal((await post('/api/onion?ip=1.2.3.4&port=22021', 'x', {})).status, 403);
  assert.equal((await post('/api/onion?ip=1.2.3.4&port=22021', 'x', { 'X-Session-Web': '1', Origin: 'https://evil.example.com' })).status, 403);
  // (fetch does not allow setting Host)
  const status = await new Promise<number>((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: PORT, path: '/', headers: { Host: 'evil.example.com' } }, res => resolve(res.statusCode ?? 0)).on('error', reject);
  });
  assert.equal(status, 421, 'DNS rebinding protection');
});
