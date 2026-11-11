// A TLS 1.3 client (RFC 8446) in the browser, for talking to Session's service nodes and seed nodes
// through a relay that only forwards TCP bytes: the relay cannot see or change what is sent.
//
// Just what these servers need: X25519 key exchange, TLS_CHACHA20_POLY1305_SHA256, no session
// resumption, 0-RTT, HelloRetryRequest or client certificates. Crypto comes from libsodium; only
// signature checks use WebCrypto.
//
// Server authentication, like the official Session clients:
//  - service nodes have self-signed certificates that are not checked (Session Desktop does not
//    either): what authenticates a node is the onion encryption to its key from the node list;
//  - seed nodes are pinned: the certificate must be the known one, and the server must prove it has
//    its key (CertificateVerify).
import { copyBytes, fromHex, randomBytes, toHex, utf8 } from '../bytes';
import { sodium } from '../sodium';
import { TransportError } from './types';

export class TlsError extends Error {}

/** The bytes to and from the server (a TCP connection through the relay). */
export type ByteStream = {
  /** the next bytes received, or null when the other side closed */
  read(): Promise<Uint8Array | null>;
  write(data: Uint8Array): Promise<void>;
  close(): void;
};

export type TlsOptions = {
  /** server_name (SNI): only for DNS names */
  serverName?: string;
  /** SHA-256 (hex) of the certificate the server must present; its CertificateVerify is checked too */
  pinnedSha256?: string;
};

const CT_CHANGE_CIPHER_SPEC = 20;
const CT_ALERT = 21;
const CT_HANDSHAKE = 22;
const CT_APPLICATION_DATA = 23;

const HS_CLIENT_HELLO = 1;
const HS_SERVER_HELLO = 2;
const HS_NEW_SESSION_TICKET = 4;
const HS_ENCRYPTED_EXTENSIONS = 8;
const HS_CERTIFICATE = 11;
const HS_CERTIFICATE_VERIFY = 15;
const HS_FINISHED = 20;
const HS_KEY_UPDATE = 24;

const TLS_CHACHA20_POLY1305_SHA256 = 0x1303;
const GROUP_X25519 = 0x001d;
/** ecdsa P-256/384, rsa_pss_rsae sha256/384/512, ed25519, and rsa_pkcs1 (for certificate signatures) */
const SIGNATURE_ALGORITHMS = [0x0403, 0x0503, 0x0804, 0x0805, 0x0806, 0x0807, 0x0401, 0x0501, 0x0601];
/** ServerHello.random of a HelloRetryRequest */
const HRR_RANDOM = 'cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c';
const MAX_RECORD = 16384;

function concat(...parts: Array<Uint8Array | ArrayLike<number>>): Uint8Array {
  const arrays = parts.map(p => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
  const out = new Uint8Array(arrays.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of arrays) {
    out.set(a, o);
    o += a.length;
  }
  return out;
}

const u16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const u24 = (n: number) => [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const withLen16 = (b: Uint8Array) => concat(u16(b.length), b);
const withLen8 = (b: Uint8Array) => concat([b.length], b);

// ------------------------------------------------------------------------------------- key schedule

const sha256 = (data: Uint8Array) => sodium().crypto_hash_sha256(data);

function hmac(key: Uint8Array, data: Uint8Array): Uint8Array {
  const s = sodium();
  const state = s.crypto_auth_hmacsha256_init(key);
  s.crypto_auth_hmacsha256_update(state, data);
  return s.crypto_auth_hmacsha256_final(state);
}

/** HKDF-Expand (RFC 5869) with SHA-256; HKDF-Extract is hmac(salt, ikm) */
function hkdfExpand(prk: Uint8Array, info: Uint8Array, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let t: Uint8Array = new Uint8Array(0);
  for (let i = 1, pos = 0; pos < length; i++) {
    t = hmac(prk, concat(t, info, [i]));
    out.set(t.subarray(0, Math.min(t.length, length - pos)), pos);
    pos += t.length;
  }
  return out;
}

function hkdfExpandLabel(secret: Uint8Array, label: string, context: Uint8Array, length: number): Uint8Array {
  return hkdfExpand(secret, concat(u16(length), withLen8(utf8(`tls13 ${label}`)), withLen8(context)), length);
}

const deriveSecret = (secret: Uint8Array, label: string, transcriptHash: Uint8Array) => hkdfExpandLabel(secret, label, transcriptHash, 32);

type TrafficKeys = { key: Uint8Array; iv: Uint8Array; seq: number };

function trafficKeys(secret: Uint8Array): TrafficKeys {
  return { key: hkdfExpandLabel(secret, 'key', new Uint8Array(0), 32), iv: hkdfExpandLabel(secret, 'iv', new Uint8Array(0), 12), seq: 0 };
}

function recordNonce(k: TrafficKeys): Uint8Array {
  const n = k.iv.slice();
  let seq = k.seq;
  for (let i = 11; i >= 4 && seq > 0; i--) {
    n[i] ^= seq % 256;
    seq = Math.floor(seq / 256);
  }
  return n;
}

function seal(k: TrafficKeys, contentType: number, data: Uint8Array): Uint8Array {
  const inner = concat(data, [contentType]);
  const header = new Uint8Array([CT_APPLICATION_DATA, 0x03, 0x03, ...u16(inner.length + 16)]);
  const ct = sodium().crypto_aead_chacha20poly1305_ietf_encrypt(inner, header, null, recordNonce(k), k.key);
  k.seq++;
  return concat(header, ct);
}

function unseal(k: TrafficKeys, header: Uint8Array, body: Uint8Array): { type: number; data: Uint8Array } {
  let inner: Uint8Array;
  try {
    inner = sodium().crypto_aead_chacha20poly1305_ietf_decrypt(null, body, header, recordNonce(k), k.key);
  } catch {
    throw new TlsError('TLS record could not be decrypted');
  }
  k.seq++;
  let end = inner.length;
  while (end > 0 && inner[end - 1] === 0) end--;
  if (end === 0) throw new TlsError('TLS record without content type');
  return { type: inner[end - 1], data: inner.subarray(0, end - 1) };
}

// -------------------------------------------------------------------------------------- certificates

/** The SubjectPublicKeyInfo of an X.509 certificate (DER), for WebCrypto. */
export function certificateSpki(der: Uint8Array): Uint8Array {
  const tlv = (buf: Uint8Array, at: number) => {
    const tag = buf[at];
    let len = buf[at + 1];
    let hdr = 2;
    if (len & 0x80) {
      const n = len & 0x7f;
      if (n < 1 || n > 3) throw new TlsError('bad certificate');
      len = 0;
      for (let i = 0; i < n; i++) len = len * 256 + buf[at + 2 + i];
      hdr += n;
    }
    if (at + hdr + len > buf.length) throw new TlsError('bad certificate');
    return { tag, start: at, contentStart: at + hdr, end: at + hdr + len };
  };
  const cert = tlv(der, 0);
  const tbs = tlv(der, cert.contentStart);
  let at = tbs.contentStart;
  let el = tlv(der, at);
  if (el.tag === 0xa0) {
    at = el.end;
    el = tlv(der, at);
  }
  // serialNumber, signature, issuer, validity, subject, then subjectPublicKeyInfo
  for (let i = 0; i < 5; i++) {
    at = el.end;
    el = tlv(der, at);
  }
  if (el.tag !== 0x30) throw new TlsError('bad certificate');
  return der.slice(el.start, el.end);
}

/** ECDSA signatures in TLS are DER; WebCrypto wants r || s */
function ecdsaRaw(sig: Uint8Array, size: number): Uint8Array {
  if (sig[0] !== 0x30) throw new TlsError('bad signature');
  let at = sig[1] & 0x80 ? 2 + (sig[1] & 0x7f) : 2;
  const out = new Uint8Array(size * 2);
  for (let i = 0; i < 2; i++) {
    if (sig[at] !== 0x02) throw new TlsError('bad signature');
    const len = sig[at + 1];
    let v = sig.subarray(at + 2, at + 2 + len);
    while (v.length > size && v[0] === 0) v = v.subarray(1);
    if (v.length > size) throw new TlsError('bad signature');
    out.set(v, i * size + size - v.length);
    at += 2 + len;
  }
  return out;
}

async function verifyCertificateVerify(certDer: Uint8Array, scheme: number, signature: Uint8Array, transcriptHash: Uint8Array): Promise<boolean> {
  const signed = concat(new Uint8Array(64).fill(0x20), utf8('TLS 1.3, server CertificateVerify'), [0], transcriptHash);
  const spki = certificateSpki(certDer);
  const subtle = globalThis.crypto.subtle;
  const pss: Record<number, [string, number]> = { 0x0804: ['SHA-256', 32], 0x0805: ['SHA-384', 48], 0x0806: ['SHA-512', 64] };
  const ec: Record<number, [string, string, number]> = { 0x0403: ['P-256', 'SHA-256', 32], 0x0503: ['P-384', 'SHA-384', 48] };
  if (pss[scheme]) {
    const [hash, saltLength] = pss[scheme];
    const key = await subtle.importKey('spki', copyBytes(spki), { name: 'RSA-PSS', hash }, false, ['verify']);
    return subtle.verify({ name: 'RSA-PSS', saltLength }, key, copyBytes(signature), copyBytes(signed));
  }
  if (ec[scheme]) {
    const [namedCurve, hash, size] = ec[scheme];
    const key = await subtle.importKey('spki', copyBytes(spki), { name: 'ECDSA', namedCurve }, false, ['verify']);
    return subtle.verify({ name: 'ECDSA', hash }, key, copyBytes(ecdsaRaw(signature, size)), copyBytes(signed));
  }
  throw new TlsError(`unsupported signature scheme 0x${scheme.toString(16)}`);
}

// ------------------------------------------------------------------------------------------ records

class Records {
  private buf: Uint8Array = new Uint8Array(0);
  private eof = false;

  constructor(private readonly io: ByteStream) {}

  /** the next record, or null at the end of the stream */
  async read(): Promise<{ header: Uint8Array; type: number; body: Uint8Array } | null> {
    while (this.buf.length < 5 || this.buf.length < 5 + ((this.buf[3] << 8) | this.buf[4])) {
      if (this.eof) {
        if (this.buf.length) throw new TlsError('connection closed in the middle of a TLS record');
        return null;
      }
      const chunk = await this.io.read();
      if (!chunk) this.eof = true;
      else this.buf = this.buf.length ? concat(this.buf, chunk) : chunk.slice();
      if (this.buf.length >= 5 && ((this.buf[3] << 8) | this.buf[4]) > MAX_RECORD + 256) throw new TlsError('TLS record too large');
    }
    const len = (this.buf[3] << 8) | this.buf[4];
    const header = this.buf.slice(0, 5);
    const body = this.buf.slice(5, 5 + len);
    this.buf = this.buf.subarray(5 + len);
    return { header, type: header[0], body };
  }
}

/** Handshake messages, which may span records or share one. */
class HandshakeReader {
  private buf: Uint8Array = new Uint8Array(0);
  push(data: Uint8Array) {
    this.buf = this.buf.length ? concat(this.buf, data) : data.slice();
  }
  next(): { type: number; body: Uint8Array; raw: Uint8Array } | null {
    if (this.buf.length < 4) return null;
    const len = (this.buf[1] << 16) | (this.buf[2] << 8) | this.buf[3];
    if (this.buf.length < 4 + len) return null;
    const raw = this.buf.slice(0, 4 + len);
    this.buf = this.buf.subarray(4 + len);
    return { type: raw[0], body: raw.subarray(4), raw };
  }
  get empty() {
    return this.buf.length === 0;
  }
}

function alertError(data: Uint8Array): TlsError {
  return new TlsError(`TLS alert ${data[1] ?? '?'} from the server`);
}

// ---------------------------------------------------------------------------------------- handshake

function clientHello(random: Uint8Array, keyShare: Uint8Array, serverName?: string): Uint8Array {
  const ext = (type: number, data: Uint8Array) => concat(u16(type), withLen16(data));
  const exts: Array<Uint8Array> = [
    ext(0x002b, withLen8(new Uint8Array([0x03, 0x04]))), // supported_versions: TLS 1.3
    ext(0x000a, withLen16(new Uint8Array(u16(GROUP_X25519)))), // supported_groups
    ext(0x000d, withLen16(new Uint8Array(SIGNATURE_ALGORITHMS.flatMap(u16)))), // signature_algorithms
    ext(0x0033, withLen16(concat(u16(GROUP_X25519), withLen16(keyShare)))), // key_share
    ext(0x0010, withLen16(withLen8(utf8('http/1.1')))), // ALPN
  ];
  if (serverName && !/^[\d.]+$/.test(serverName) && !serverName.includes(':')) {
    exts.unshift(ext(0x0000, withLen16(concat([0], withLen16(utf8(serverName)))))); // server_name
  }
  const body = concat(
    [0x03, 0x03],
    random,
    [0], // legacy_session_id: empty
    withLen16(new Uint8Array(u16(TLS_CHACHA20_POLY1305_SHA256))),
    [1, 0], // legacy_compression_methods: null
    withLen16(concat(...exts))
  );
  return concat([HS_CLIENT_HELLO], u24(body.length), body);
}

function parseServerHello(body: Uint8Array): { serverKey: Uint8Array } {
  let at = 2;
  const random = body.subarray(at, at + 32);
  at += 32;
  if (toHex(random) === HRR_RANDOM) throw new TlsError('the server asked for a different key exchange');
  const sidLen = body[at];
  at += 1 + sidLen;
  const suite = (body[at] << 8) | body[at + 1];
  at += 3;
  if (suite !== TLS_CHACHA20_POLY1305_SHA256) throw new TlsError(`the server chose cipher suite 0x${suite.toString(16)}`);
  const extEnd = at + 2 + ((body[at] << 8) | body[at + 1]);
  at += 2;
  let version = 0;
  let serverKey: Uint8Array | null = null;
  while (at + 4 <= extEnd) {
    const type = (body[at] << 8) | body[at + 1];
    const len = (body[at + 2] << 8) | body[at + 3];
    const data = body.subarray(at + 4, at + 4 + len);
    at += 4 + len;
    if (type === 0x002b) version = (data[0] << 8) | data[1];
    if (type === 0x0033) {
      const group = (data[0] << 8) | data[1];
      const keyLen = (data[2] << 8) | data[3];
      if (group !== GROUP_X25519 || keyLen !== 32) throw new TlsError('unexpected key share');
      serverKey = data.slice(4, 36);
    }
  }
  if (version !== 0x0304) throw new TlsError('the server does not speak TLS 1.3');
  if (!serverKey) throw new TlsError('no key share from the server');
  return { serverKey };
}

/** The leaf certificate (DER) of a Certificate message. */
function firstCertificate(body: Uint8Array): Uint8Array | null {
  let at = 1 + body[0]; // certificate_request_context
  const listEnd = at + 3 + ((body[at] << 16) | (body[at + 1] << 8) | body[at + 2]);
  at += 3;
  if (at + 3 > listEnd) return null;
  const len = (body[at] << 16) | (body[at + 1] << 8) | body[at + 2];
  return body.slice(at + 3, at + 3 + len);
}

export class TlsConnection {
  private appIn: Array<Uint8Array> = [];
  private closed = false;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(
    private readonly io: ByteStream,
    private readonly records: Records,
    private readKeys: TrafficKeys,
    private writeKeys: TrafficKeys,
    private readSecret: Uint8Array,
    private writeSecret: Uint8Array,
    /** the certificate the server presented (DER) */
    readonly certificate: Uint8Array | null
  ) {}

  /** Sends application data (in records of at most 16 KiB). */
  write(data: Uint8Array): Promise<void> {
    const run = async () => {
      if (this.closed) throw new TlsError('TLS connection is closed');
      for (let i = 0; i < data.length || (i === 0 && data.length === 0); i += MAX_RECORD) {
        await this.io.write(seal(this.writeKeys, CT_APPLICATION_DATA, data.subarray(i, i + MAX_RECORD)));
        if (!data.length) break;
      }
    };
    const p = this.writeChain.then(run);
    this.writeChain = p.catch(() => undefined);
    return p;
  }

  /** The next application data received, or null when the server closed the connection. */
  async read(): Promise<Uint8Array | null> {
    if (this.appIn.length) return this.appIn.shift()!;
    const hs = new HandshakeReader();
    for (;;) {
      if (this.closed) return null;
      const rec = await this.records.read();
      if (!rec) {
        this.closed = true;
        return null;
      }
      if (rec.type === CT_CHANGE_CIPHER_SPEC) continue;
      if (rec.type !== CT_APPLICATION_DATA) throw new TlsError(`unexpected TLS record type ${rec.type}`);
      const { type, data } = unseal(this.readKeys, rec.header, rec.body);
      if (type === CT_APPLICATION_DATA) {
        if (data.length) return data;
        continue;
      }
      if (type === CT_ALERT) {
        this.closed = true;
        if (data[1] === 0) return null; // close_notify
        throw alertError(data);
      }
      if (type !== CT_HANDSHAKE) throw new TlsError(`unexpected TLS content type ${type}`);
      hs.push(data);
      for (let m = hs.next(); m; m = hs.next()) {
        if (m.type === HS_NEW_SESSION_TICKET) continue; // no resumption
        if (m.type !== HS_KEY_UPDATE) throw new TlsError(`unexpected handshake message ${m.type}`);
        this.readSecret = hkdfExpandLabel(this.readSecret, 'traffic upd', new Uint8Array(0), 32);
        this.readKeys = trafficKeys(this.readSecret);
        if (m.body[0] === 1) {
          // update_requested: answer, then use new keys for sending too
          const msg = concat([HS_KEY_UPDATE], u24(1), [0]);
          const run = async () => {
            await this.io.write(seal(this.writeKeys, CT_HANDSHAKE, msg));
            this.writeSecret = hkdfExpandLabel(this.writeSecret, 'traffic upd', new Uint8Array(0), 32);
            this.writeKeys = trafficKeys(this.writeSecret);
          };
          const p = this.writeChain.then(run);
          this.writeChain = p.catch(() => undefined);
          await p;
        }
      }
    }
  }

  close() {
    if (!this.closed) {
      this.closed = true;
      try {
        void this.io.write(seal(this.writeKeys, CT_ALERT, new Uint8Array([1, 0]))).catch(() => undefined);
      } catch {
        /* the stream is gone already */
      }
    }
    this.io.close();
  }

  get isClosed() {
    return this.closed;
  }
}

/** Runs the TLS 1.3 handshake over `io`. */
export async function tlsConnect(io: ByteStream, opts: TlsOptions = {}): Promise<TlsConnection> {
  const s = sodium();
  const priv = randomBytes(32);
  const pub = s.crypto_scalarmult_base(priv);
  const records = new Records(io);
  try {
    const ch = clientHello(randomBytes(32), pub, opts.serverName);
    await io.write(concat([CT_HANDSHAKE, 0x03, 0x01], u16(ch.length), ch));
    const transcript: Array<Uint8Array> = [ch];
    const th = () => sha256(concat(...transcript));

    // ServerHello (plaintext)
    const plain = new HandshakeReader();
    let sh: { type: number; body: Uint8Array; raw: Uint8Array } | null = null;
    while (!sh) {
      const rec = await records.read();
      if (!rec) throw new TlsError('connection closed during the TLS handshake');
      if (rec.type === CT_ALERT) throw alertError(rec.body);
      if (rec.type !== CT_HANDSHAKE) throw new TlsError(`unexpected TLS record type ${rec.type}`);
      plain.push(rec.body);
      sh = plain.next();
    }
    if (sh.type !== HS_SERVER_HELLO) throw new TlsError('expected ServerHello');
    if (!plain.empty) throw new TlsError('unexpected data after ServerHello');
    const { serverKey } = parseServerHello(sh.body);
    transcript.push(sh.raw);
    const shared = s.crypto_scalarmult(priv, serverKey);
    if (shared.every(b => b === 0)) throw new TlsError('bad key share');

    const zeros = new Uint8Array(32);
    const early = hmac(zeros, zeros);
    const hsSecret = hmac(deriveSecret(early, 'derived', sha256(new Uint8Array(0))), shared);
    shared.fill(0);
    const cHs = deriveSecret(hsSecret, 'c hs traffic', th());
    const sHs = deriveSecret(hsSecret, 's hs traffic', th());
    const sKeys = trafficKeys(sHs);
    const cKeys = trafficKeys(cHs);

    // EncryptedExtensions, Certificate, CertificateVerify, Finished
    const hs = new HandshakeReader();
    let certificate: Uint8Array | null = null;
    let verified = false;
    for (let done = false; !done; ) {
      const rec = await records.read();
      if (!rec) throw new TlsError('connection closed during the TLS handshake');
      if (rec.type === CT_CHANGE_CIPHER_SPEC) continue;
      if (rec.type === CT_ALERT) throw alertError(rec.body);
      if (rec.type !== CT_APPLICATION_DATA) throw new TlsError(`unexpected TLS record type ${rec.type}`);
      const { type, data } = unseal(sKeys, rec.header, rec.body);
      if (type === CT_ALERT) throw alertError(data);
      if (type !== CT_HANDSHAKE) throw new TlsError('expected handshake data');
      hs.push(data);
      for (let m = hs.next(); m && !done; m = hs.next()) {
        switch (m.type) {
          case HS_ENCRYPTED_EXTENSIONS:
            transcript.push(m.raw);
            break;
          case HS_CERTIFICATE:
            certificate = firstCertificate(m.body);
            transcript.push(m.raw);
            if (opts.pinnedSha256) {
              if (!certificate || toHex(sha256(certificate)) !== opts.pinnedSha256.toLowerCase()) {
                throw new TlsError('the server certificate is not the pinned one');
              }
            }
            break;
          case HS_CERTIFICATE_VERIFY: {
            if (opts.pinnedSha256) {
              const scheme = (m.body[0] << 8) | m.body[1];
              const sig = m.body.subarray(4, 4 + ((m.body[2] << 8) | m.body[3]));
              if (!certificate || !(await verifyCertificateVerify(certificate, scheme, sig, th()))) {
                throw new TlsError('the server could not prove that it has the pinned certificate');
              }
              verified = true;
            }
            transcript.push(m.raw);
            break;
          }
          case HS_FINISHED: {
            const expected = hmac(hkdfExpandLabel(sHs, 'finished', new Uint8Array(0), 32), th());
            if (m.body.length !== 32 || !s.memcmp(m.body, expected)) throw new TlsError('TLS handshake integrity check failed');
            transcript.push(m.raw);
            done = true;
            break;
          }
          default:
            throw new TlsError(`unexpected handshake message ${m.type}`);
        }
      }
      if (done && !hs.empty) throw new TlsError('unexpected data after the server Finished');
    }
    if (opts.pinnedSha256 && !verified) throw new TlsError('the server did not authenticate');

    const master = hmac(deriveSecret(hsSecret, 'derived', sha256(new Uint8Array(0))), zeros);
    const cAp = deriveSecret(master, 'c ap traffic', th());
    const sAp = deriveSecret(master, 's ap traffic', th());
    const finished = hmac(hkdfExpandLabel(cHs, 'finished', new Uint8Array(0), 32), th());
    await io.write(seal(cKeys, CT_HANDSHAKE, concat([HS_FINISHED], u24(32), finished)));
    return new TlsConnection(io, records, trafficKeys(sAp), trafficKeys(cAp), sAp, cAp, certificate);
  } catch (e) {
    io.close();
    // relay and network errors stay what they are
    throw e instanceof TlsError || e instanceof TransportError ? e : new TlsError((e as Error).message);
  } finally {
    priv.fill(0);
  }
}

/** "AB:CD:…" or "abcd…" to lowercase hex */
export const normalizeFingerprint = (fp: string) => toHex(fromHex(fp.replace(/:/g, '').toLowerCase()));
