// File server access (uploads/downloads go through onion requests, like the official clients).
import { sodium } from '../sodium';
import type { Network } from './network';
import type { ServerDest } from './onion';
import { fromUtf8 } from '../bytes';

export const DEFAULT_FILE_SERVER = {
  url: 'http://filev2.getsession.org',
  host: 'filev2.getsession.org',
  edPk: 'b8eef9821445ae16e2e97ef8aa6fe782fd11ad5253cd6723b281341dba22e371',
  xPk: '09324794aa9c11948189762d198c618148e9136ac9582068180661208927ef34',
};

export type ParsedFileUrl = {
  fileId: string;
  server: ServerDest & { edPk: string; base: string };
  endpoint: string;
  deterministic: boolean;
  /** profile key carried in some desktop-internal urls (`e=`) */
  profileKeyHex: string | null;
};

function isOfficialHost(host: string) {
  return host === 'getsession.org' || host.endsWith('.getsession.org');
}

/**
 * Parses a file server URL: `http(s)://host[:port]/file/<id>[#d][&p=<ed25519 hex>]`.
 * Mirrors the rules of session-android FileServerApis.parseAttachmentUrl and session-desktop url.ts.
 */
export function parseFileUrl(raw: string): ParsedFileUrl | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const segs = url.pathname.split('/').filter(Boolean);
  if (segs.length !== 2 || segs[0] !== 'file' || !segs[1]) return null;
  const fileId = segs[1];
  if (!/^[A-Za-z0-9_\-]{1,128}$/.test(fileId)) return null;
  let deterministic = false;
  let pk: string | null = null;
  let profileKeyHex: string | null = null;
  for (const part of (url.hash || '').replace(/^#/, '').split('&')) {
    if (!part) continue;
    if (part === 'd' || part === 'd=' || part.startsWith('d=')) deterministic = true;
    else if (part.toLowerCase().startsWith('p=')) pk = part.slice(2).toLowerCase() || null;
    else if (part.startsWith('e=')) profileKeyHex = part.slice(2) || null;
  }
  const host = url.hostname.toLowerCase();
  if (!pk) {
    if (host === DEFAULT_FILE_SERVER.host || isOfficialHost(host)) pk = DEFAULT_FILE_SERVER.edPk;
    else return null; // no way to encrypt an onion request to an unknown server
  }
  if (!/^[0-9a-f]{64}$/.test(pk)) return null;
  let xPk: string;
  try {
    xPk =
      pk === DEFAULT_FILE_SERVER.edPk
        ? DEFAULT_FILE_SERVER.xPk
        : sodium().to_hex(sodium().crypto_sign_ed25519_pk_to_curve25519(sodium().from_hex(pk)));
  } catch {
    return null;
  }
  const protocol = url.protocol === 'http:' ? 'http' : 'https';
  const port = url.port ? Number(url.port) : protocol === 'http' ? 80 : 443;
  return {
    fileId,
    deterministic,
    profileKeyHex,
    endpoint: `/file/${fileId}`,
    server: { host, protocol, port, x25519: xPk, edPk: pk, base: `${url.protocol}//${url.host}` },
  };
}

const defaultDest = (): ServerDest => ({
  host: DEFAULT_FILE_SERVER.host,
  protocol: 'http',
  port: 80,
  x25519: DEFAULT_FILE_SERVER.xPk,
});

export async function uploadToFileServer(
  net: Network,
  data: Uint8Array,
  deterministic = true
): Promise<{ id: string; url: string; expiresMs: number | null }> {
  const r = await net.serverRequest(
    defaultDest(),
    { method: 'POST', endpoint: '/file', headers: {}, body: data },
    { timeoutMs: 60000, attempts: 3 }
  );
  if (r.code < 200 || r.code > 299) throw new Error(`file upload failed (${r.code})`);
  const j = JSON.parse(fromUtf8(r.body));
  const id = j?.id;
  if (id === undefined || id === null || String(id) === '') throw new Error('file server did not return an id');
  const expires = typeof j.expires === 'number' ? Math.floor(j.expires * 1000) : null;
  return {
    id: String(id),
    url: `${DEFAULT_FILE_SERVER.url}/file/${id}${deterministic ? '#d' : ''}`,
    expiresMs: expires,
  };
}

export class FileNotFoundError extends Error {}

export async function downloadFromFileServer(net: Network, rawUrl: string): Promise<Uint8Array> {
  const p = parseFileUrl(rawUrl);
  if (!p) throw new Error('unsupported attachment url');
  const r = await net.serverRequest(
    { host: p.server.host, protocol: p.server.protocol, port: p.server.port, x25519: p.server.x25519 },
    { method: 'GET', endpoint: p.endpoint, headers: {} },
    { timeoutMs: 60000, attempts: 3 }
  );
  if (r.code === 404) throw new FileNotFoundError('file no longer exists on the file server');
  if (r.code < 200 || r.code > 299) throw new Error(`file download failed (${r.code})`);
  if (!r.body.length) throw new Error('downloaded file is empty');
  return r.body;
}
