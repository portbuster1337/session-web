// Onion request construction and response parsing.
//
// Request (3 hops + destination):  client -> guard -> hop2 -> hop3 -> destination
// Every layer is [u32le len][ciphertext]{json routing}, where each ciphertext is
// AES-256-GCM(HMAC-SHA256(key="LOKI", X25519(eph_sk, hop_pk))), iv(12) prepended, tag appended.
//
// Destinations:
//  - service node RPC ("v3"): payload [len][{"jsonrpc","method","params"}]{"headers":...}, response is
//    base64(AES-GCM(json{status, body})) — see session-desktop ts/session/apis/snode_api/onions.ts
//  - servers (file server, SOGS) ("v4"): payload is bencoded l<info json><body>e, final routing
//    {host,target:"/oxen/v4/lsrpc",method,protocol,port}; response AES-GCM(bencoded l<meta><body>e)
import { concat, fromBase64, fromUtf8, isBase64, toHex, u32le, utf8, copyBytes } from '../bytes';
import { sodium } from '../sodium';
import type { Snode } from './types';

export type HopCtx = { ciphertext: Uint8Array; symmetricKey: Uint8Array; ephemeralKey: Uint8Array };

const LOKI_SALT = utf8('LOKI');

async function deriveSymmetricKey(theirX25519: Uint8Array, ourSk: Uint8Array): Promise<Uint8Array> {
  const shared = sodium().crypto_scalarmult(ourSk, theirX25519);
  const k = await crypto.subtle.importKey(
    'raw',
    copyBytes(LOKI_SALT),
    { name: 'HMAC', hash: { name: 'SHA-256' } },
    false,
    ['sign']
  );
  const out = new Uint8Array(await crypto.subtle.sign({ name: 'HMAC', hash: 'SHA-256' }, k, copyBytes(shared)));
  shared.fill(0);
  return out;
}

export async function aesGcmEncrypt(key: Uint8Array, plaintext: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await crypto.subtle.importKey('raw', copyBytes(key), { name: 'AES-GCM' }, false, ['encrypt']);
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, k, copyBytes(plaintext))
  );
  return concat(iv, ct);
}

export async function aesGcmDecrypt(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  if (data.length < 12 + 16) throw new Error('onion response too short');
  const k = await crypto.subtle.importKey('raw', copyBytes(key), { name: 'AES-GCM' }, false, ['decrypt']);
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: copyBytes(data.subarray(0, 12)), tagLength: 128 },
      k,
      copyBytes(data.subarray(12))
    )
  );
}

export async function encryptForX25519(x25519Hex: string, plaintext: Uint8Array): Promise<HopCtx> {
  const s = sodium();
  const eph = s.crypto_box_keypair();
  const pk = s.from_hex(x25519Hex);
  const symmetricKey = await deriveSymmetricKey(pk, eph.privateKey);
  eph.privateKey.fill(0);
  const ciphertext = await aesGcmEncrypt(symmetricKey, plaintext);
  return { ciphertext, symmetricKey, ephemeralKey: eph.publicKey };
}

function withJson(ciphertext: Uint8Array, json: Record<string, unknown>): Uint8Array {
  return concat(u32le(ciphertext.length), ciphertext, utf8(JSON.stringify(json)));
}

export type ServerDest = { host: string; protocol: 'http' | 'https'; port: number; x25519: string };

type FinalHop = { kind: 'snode'; ed25519: string } | { kind: 'server'; server: ServerDest };

async function wrapLayers(path: Array<Snode>, dest: HopCtx, finalHop: FinalHop): Promise<Uint8Array> {
  if (!path.length) throw new Error('empty onion path');
  let ctx = dest;
  for (let i = path.length - 1; i >= 0; i--) {
    let routing: Record<string, unknown>;
    if (i === path.length - 1) {
      if (finalHop.kind === 'server') {
        routing = {
          host: finalHop.server.host,
          target: '/oxen/v4/lsrpc',
          method: 'POST',
          ephemeral_key: toHex(ctx.ephemeralKey),
        };
        if (finalHop.server.protocol === 'http') {
          routing.protocol = 'http';
          routing.port = finalHop.server.port || 80;
        } else if (finalHop.server.port && finalHop.server.port !== 443) {
          routing.protocol = 'https';
          routing.port = finalHop.server.port;
        }
      } else {
        routing = { destination: finalHop.ed25519, ephemeral_key: toHex(ctx.ephemeralKey) };
      }
    } else {
      routing = { destination: path[i + 1].ed25519, ephemeral_key: toHex(ctx.ephemeralKey) };
    }
    ctx = await encryptForX25519(path[i].x25519, withJson(ctx.ciphertext, routing));
  }
  return withJson(ctx.ciphertext, { ephemeral_key: toHex(ctx.ephemeralKey) });
}

/** Builds an onion request to a service node RPC endpoint (storage_rpc/v1 semantics). */
export async function buildSnodeOnion(
  path: Array<Snode>,
  target: Snode,
  rpc: { method: string; params: unknown }
): Promise<{ payload: Uint8Array; key: Uint8Array }> {
  const body = utf8(JSON.stringify({ jsonrpc: '2.0', method: rpc.method, params: rpc.params }));
  const inner = withJson(body, { headers: { 'Content-Type': 'application/json' }, body: null });
  const dest = await encryptForX25519(target.x25519, inner);
  const payload = await wrapLayers(path, dest, { kind: 'snode', ed25519: target.ed25519 });
  return { payload, key: dest.symmetricKey };
}

export type V4Request = {
  method: string;
  endpoint: string;
  headers?: Record<string, string>;
  body?: Uint8Array | string | null;
};

export function encodeV4Request(req: V4Request): Uint8Array {
  const info = utf8(JSON.stringify({ method: req.method, endpoint: req.endpoint, headers: req.headers ?? {} }));
  const parts = [utf8(`l${info.length}:`), info];
  if (req.body !== undefined && req.body !== null && req.body.length) {
    const b = typeof req.body === 'string' ? utf8(req.body) : req.body;
    parts.push(utf8(`${b.length}:`), b);
  }
  parts.push(utf8('e'));
  return concat(...parts);
}

export async function buildServerOnion(
  path: Array<Snode>,
  server: ServerDest,
  req: V4Request
): Promise<{ payload: Uint8Array; key: Uint8Array }> {
  const dest = await encryptForX25519(server.x25519, encodeV4Request(req));
  const payload = await wrapLayers(path, dest, { kind: 'server', server });
  return { payload, key: dest.symmetricKey };
}

export class OnionPathError extends Error {
  constructor(
    public readonly httpStatus: number,
    public readonly text: string,
    public readonly nodeNotFound: string | null
  ) {
    super(`onion path error ${httpStatus}${text ? `: ${text.slice(0, 120)}` : ''}`);
  }
}

export const NEXT_NODE_NOT_FOUND_PREFIX = 'Next node not found: ';

function checkPath(httpStatus: number, body: Uint8Array) {
  if (httpStatus === 200) return;
  let text = '';
  try {
    text = fromUtf8(body, true);
  } catch {
    text = '';
  }
  const nnf = text.startsWith(NEXT_NODE_NOT_FOUND_PREFIX)
    ? text.slice(NEXT_NODE_NOT_FOUND_PREFIX.length).trim()
    : null;
  throw new OnionPathError(httpStatus, text, nnf);
}

export type SnodeOnionResult = { status: number; body: string };

export async function parseSnodeOnionResponse(
  httpStatus: number,
  body: Uint8Array,
  key: Uint8Array
): Promise<SnodeOnionResult> {
  checkPath(httpStatus, body);
  let text = fromUtf8(body).trim();
  if (!text) throw new OnionPathError(httpStatus, 'empty response', null);
  try {
    const j = JSON.parse(text);
    if (j && typeof j.result === 'string') text = j.result;
  } catch {
    /* plain base64 */
  }
  if (!isBase64(text)) throw new OnionPathError(httpStatus, 'response is not base64', null);
  const plain = await aesGcmDecrypt(key, fromBase64(text));
  const j = JSON.parse(fromUtf8(plain));
  const status = typeof j.status_code === 'number' ? j.status_code : j.status;
  const b = typeof j.body === 'string' ? j.body : JSON.stringify(j.body ?? j);
  return { status: typeof status === 'number' ? status : 0, body: b };
}

export type ServerOnionResult = {
  code: number;
  headers: Record<string, string>;
  body: Uint8Array;
};

export async function parseServerOnionResponse(
  httpStatus: number,
  body: Uint8Array,
  key: Uint8Array
): Promise<ServerOnionResult> {
  checkPath(httpStatus, body);
  const plain = await aesGcmDecrypt(key, body);
  return decodeV4Response(plain);
}

/** l<len>:<json-meta><len>:<body>e  (body always present in responses) */
export function decodeV4Response(bin: Uint8Array): ServerOnionResult {
  if (!bin.length || bin[0] !== 0x6c || bin[bin.length - 1] !== 0x65) {
    throw new Error('v4 response is missing prefix/suffix');
  }
  let pos = 1;
  const readStr = (): Uint8Array => {
    const colon = bin.indexOf(0x3a, pos);
    if (colon < 0) throw new Error('bad v4 response');
    const len = Number(fromUtf8(bin.subarray(pos, colon)));
    if (!Number.isFinite(len) || len < 0) throw new Error('bad v4 response length');
    const start = colon + 1;
    pos = start + len;
    if (pos > bin.length - 1) throw new Error('v4 response truncated');
    return bin.subarray(start, pos);
  };
  const meta = JSON.parse(fromUtf8(readStr()));
  const respBody = bin[pos] === 0x65 ? new Uint8Array(0) : readStr().slice();
  const headers: Record<string, string> = {};
  if (meta && meta.headers && typeof meta.headers === 'object') {
    for (const [k, v] of Object.entries(meta.headers)) headers[k.toLowerCase()] = String(v);
  }
  return { code: typeof meta.code === 'number' ? meta.code : 0, headers, body: respBody };
}
