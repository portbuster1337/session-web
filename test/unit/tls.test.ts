// The TLS 1.3 client the browser uses to talk to service nodes and seed nodes through a relay,
// against Node's TLS server (OpenSSL) configured like those servers.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import tls from 'node:tls';
import path from 'node:path';
import crypto from 'node:crypto';
import { sodiumReady } from '../../src/core/sodium';
import { fromUtf8, randomBytes, utf8 } from '../../src/core/bytes';
import { TlsError, tlsConnect, type ByteStream } from '../../src/core/net/tls';

await sodiumReady();

const FIX = path.join(import.meta.dirname, '../fixtures/tls');
const pem = (n: string) => fs.readFileSync(path.join(FIX, n), 'utf8');
const sha256OfCert = (certPem: string) => crypto.createHash('sha256').update(new crypto.X509Certificate(certPem).raw).digest('hex');

type Server = { port: number; close: () => void };
const servers: Array<Server> = [];

/** echoes everything back; "close" makes it end the connection */
function startServer(kind: 'ec' | 'rsa'): Promise<Server> {
  return new Promise(resolve => {
    const srv = tls.createServer(
      { key: pem(`${kind}.key`), cert: pem(`${kind}.pem`), minVersion: 'TLSv1.3', ciphers: 'TLS_CHACHA20_POLY1305_SHA256', ecdhCurve: 'X25519' },
      sock => {
        sock.on('data', d => (String(d) === 'close' ? sock.end() : sock.write(d)));
        sock.on('error', () => undefined);
      }
    );
    const conns = new Set<net.Socket>();
    srv.on('connection', c => {
      conns.add(c);
      c.on('close', () => conns.delete(c));
    });
    srv.listen(0, '127.0.0.1', () => {
      const s = {
        port: (srv.address() as net.AddressInfo).port,
        close: () => {
          for (const c of conns) c.destroy();
          srv.close();
        },
      };
      servers.push(s);
      resolve(s);
    });
  });
}

/** a plain TCP connection as the ByteStream (in the app it is a stream through the relay) */
function tcp(port: number, opts: { corruptAfter?: number } = {}): Promise<ByteStream & { flip: () => void }> {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, '127.0.0.1');
    const queue: Array<Uint8Array | null> = [];
    let waiter: ((v: Uint8Array | null) => void) | null = null;
    let seen = 0;
    let corrupt = false;
    const push = (v: Uint8Array | null) => {
      if (waiter) {
        const w = waiter;
        waiter = null;
        w(v);
      } else queue.push(v);
    };
    sock.on('data', d => {
      const b = new Uint8Array(d);
      seen += b.length;
      if (corrupt && opts.corruptAfter !== undefined && seen > opts.corruptAfter) {
        b[b.length - 1] ^= 1;
        corrupt = false;
      }
      push(b);
    });
    sock.on('end', () => push(null));
    sock.on('error', () => push(null));
    sock.on('connect', () =>
      resolve({
        read: () => (queue.length ? Promise.resolve(queue.shift()!) : new Promise(r => (waiter = r))),
        write: data => new Promise(r => sock.write(data, () => r())),
        close: () => sock.destroy(),
        flip: () => (corrupt = true),
      })
    );
    sock.on('error', reject);
  });
}

let ec: Server;
let rsa: Server;
before(async () => {
  ec = await startServer('ec');
  rsa = await startServer('rsa');
});
after(() => servers.forEach(s => s.close()));

async function readAll(c: { read: () => Promise<Uint8Array | null> }, n: number) {
  const parts: Array<Uint8Array> = [];
  let got = 0;
  while (got < n) {
    const d = await c.read();
    if (!d) break;
    parts.push(d);
    got += d.length;
  }
  return Buffer.concat(parts);
}

test('handshake (X25519, ChaCha20-Poly1305) with a self-signed node certificate, data both ways', async () => {
  const c = await tlsConnect(await tcp(ec.port));
  assert.ok(c.certificate && c.certificate.length > 100, 'the server certificate is available');
  await c.write(utf8('hello node'));
  assert.equal(fromUtf8(await c.read() as Uint8Array), 'hello node');
  // more than one TLS record (16 KiB) each way
  const big = randomBytes(100_000);
  await c.write(big);
  assert.deepEqual(new Uint8Array(await readAll(c, big.length)), big);
  c.close();
});

test('pinned certificates: the right one connects (and proves it has the key), others are refused', async () => {
  for (const [server, kind] of [
    [ec, 'ec'],
    [rsa, 'rsa'],
  ] as const) {
    const c = await tlsConnect(await tcp(server.port), { serverName: 'seed.test', pinnedSha256: sha256OfCert(pem(`${kind}.pem`)) });
    await c.write(utf8('pinned'));
    assert.equal(fromUtf8(await c.read() as Uint8Array), 'pinned', `${kind}: ECDSA / RSA-PSS CertificateVerify checked`);
    c.close();
  }
  await assert.rejects(tlsConnect(await tcp(rsa.port), { pinnedSha256: sha256OfCert(pem('ec.pem')) }), TlsError);
  await assert.rejects(tlsConnect(await tcp(ec.port), { pinnedSha256: '00'.repeat(32) }), /not the pinned one/);
});

test('the end of the connection, and records changed on the way, are noticed', async () => {
  const c = await tlsConnect(await tcp(ec.port));
  await c.write(utf8('close'));
  assert.equal(await c.read(), null, 'closed by the server');

  const stream = await tcp(ec.port, { corruptAfter: 0 });
  const d = await tlsConnect(stream);
  stream.flip();
  await d.write(utf8('tamper with my answer'));
  await assert.rejects(d.read(), /could not be decrypted/);
});

test('a server that does not speak TLS 1.3 with these parameters is refused', async () => {
  const srv = tls.createServer({ key: pem('ec.key'), cert: pem('ec.pem'), maxVersion: 'TLSv1.2' }, s => s.on('error', () => undefined));
  const conns = new Set<net.Socket>();
  srv.on('connection', c => conns.add(c));
  await new Promise<void>(r => srv.listen(0, '127.0.0.1', () => r()));
  try {
    await assert.rejects(tlsConnect(await tcp((srv.address() as net.AddressInfo).port)), TlsError);
  } finally {
    for (const c of conns) c.destroy();
    srv.close();
  }
});
