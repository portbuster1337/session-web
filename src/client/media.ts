// Browser-side media processing. Privacy first: photos are re-encoded through a canvas (drops EXIF
// incl. GPS, camera serials, thumbnails), MP4/MOV videos get their metadata boxes (udta/meta/XMP,
// which carry e.g. GPS location on phones) neutralised in place without touching the media data.
import type { OutgoingFile } from './types';

export const MAX_ATTACHMENT_BYTES = 10_218_286;

/** Best-effort MIME detection from magic bytes (File.type is often empty or wrong). */
export function sniffMime(data: Uint8Array, fallback = 'application/octet-stream'): string {
  const b = data;
  const s = (o: number, str: string) => {
    for (let i = 0; i < str.length; i++) if (b[o + i] !== str.charCodeAt(i)) return false;
    return true;
  };
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && s(0, '\x89PNG\r\n\x1a\n')) return 'image/png';
  if (b.length >= 6 && (s(0, 'GIF87a') || s(0, 'GIF89a'))) return 'image/gif';
  if (b.length >= 12 && s(0, 'RIFF') && s(8, 'WEBP')) return 'image/webp';
  if (b.length >= 2 && s(0, 'BM')) return 'image/bmp';
  if (b.length >= 12 && s(4, 'ftyp')) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
    if (['heic', 'heix', 'hevc', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) return 'image/heic';
    if (brand === 'avif' || brand === 'avis') return 'image/avif';
    if (brand === 'qt  ') return 'video/quicktime';
    if (brand.startsWith('M4A')) return 'audio/mp4';
    return 'video/mp4';
  }
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
    return fallback.startsWith('audio/') ? fallback : 'video/webm';
  }
  if (b.length >= 4 && s(0, 'OggS')) return 'audio/ogg';
  if (b.length >= 3 && (s(0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0))) return 'audio/mpeg';
  if (b.length >= 4 && s(0, '%PDF')) return 'application/pdf';
  return fallback;
}

export function isImage(ct: string) {
  return ct.startsWith('image/');
}
export function isVideo(ct: string) {
  return ct.startsWith('video/');
}
export function isAudio(ct: string) {
  return ct.startsWith('audio/') && !ct.endsWith('aiff');
}

/** Image types a browser can render safely in <img> (no SVG: active content). */
export function canDisplayImage(ct: string) {
  return ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp', 'image/avif', 'image/apng', 'image/x-icon'].includes(
    ct.split(';')[0].trim().toLowerCase()
  );
}

/** For playback, QuickTime (.mov from iPhones) is ISO-BMFF and plays in Chromium when labelled mp4. */
export function playbackMime(ct: string) {
  const base = ct.split(';')[0].trim().toLowerCase();
  if (base === 'video/quicktime' || base === 'video/x-m4v' || base === 'video/3gpp') return 'video/mp4';
  if (base === 'audio/x-m4a' || base === 'audio/m4a' || base === 'audio/aac') return 'audio/mp4';
  if (base === 'audio/mp3') return 'audio/mpeg';
  return base;
}

// ------------------------------------------------------------------------------------------------
// MP4 / MOV metadata neutralisation

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'dinf', 'udta', 'mvex', 'moof', 'traf', 'meta']);
const STRIP = new Set(['udta', 'meta', 'XMP_', 'uuid']);
const XMP_UUID = 'be7acfcb97a942e89c71999491e3afac';

/**
 * Renames metadata boxes to 'free' and zeroes their payload. Offsets of all other boxes are
 * unchanged, so sample tables (stco/co64) stay valid. Returns the number of boxes neutralised.
 */
export function stripMp4Metadata(data: Uint8Array): number {
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let count = 0;
  const walk = (start: number, end: number, depth: number, parent: string) => {
    let pos = start;
    while (pos + 8 <= end) {
      let size = dv.getUint32(pos);
      const type = String.fromCharCode(data[pos + 4], data[pos + 5], data[pos + 6], data[pos + 7]);
      let header = 8;
      if (size === 1) {
        if (pos + 16 > end) return;
        size = dv.getUint32(pos + 8) * 2 ** 32 + dv.getUint32(pos + 12);
        header = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < header || pos + size > end) return;
      let strip = STRIP.has(type) && (depth > 0 || type !== 'uuid');
      if (type === 'uuid') {
        let id = '';
        for (let i = 0; i < 16 && pos + header + i < end; i++) id += data[pos + header + i].toString(16).padStart(2, '0');
        strip = id === XMP_UUID;
      }
      // 'meta' inside a trak's 'mdia' 'hdlr' context is not a thing; any meta/udta is metadata
      if (strip) {
        data[pos + 4] = 0x66; // f
        data[pos + 5] = 0x72; // r
        data[pos + 6] = 0x65; // e
        data[pos + 7] = 0x65; // e
        data.fill(0, pos + header, pos + size);
        count++;
      } else if (CONTAINERS.has(type) && depth < 8) {
        walk(pos + header, pos + size, depth + 1, type);
      }
      void parent;
      pos += size;
    }
  };
  walk(0, data.length, 0, '');
  return count;
}

// ------------------------------------------------------------------------------------------------
// Images

async function decodeImage(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions);
}

function canvasToBlob(canvas: OffscreenCanvas | HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  if ('convertToBlob' in canvas) return (canvas as OffscreenCanvas).convertToBlob({ type, quality });
  return new Promise((resolve, reject) =>
    (canvas as HTMLCanvasElement).toBlob(b => (b ? resolve(b) : reject(new Error('encode failed'))), type, quality)
  );
}

function makeCanvas(w: number, h: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

async function reencodeImage(
  data: Uint8Array,
  type: string,
  maxSide: number,
  outType: string,
  quality: number
): Promise<{ data: Uint8Array; width: number; height: number; contentType: string }> {
  const bmp = await decodeImage(new Blob([data as BlobPart], { type }));
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  if (outType === 'image/jpeg') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob = await canvasToBlob(canvas, outType, quality);
  return { data: new Uint8Array(await blob.arrayBuffer()), width: w, height: h, contentType: blob.type || outType };
}

export async function imageDimensions(data: Uint8Array, type: string): Promise<{ width: number; height: number } | null> {
  try {
    const bmp = await decodeImage(new Blob([data as BlobPart], { type }));
    const r = { width: bmp.width, height: bmp.height };
    bmp.close();
    return r;
  } catch {
    return null;
  }
}

function isAnimated(data: Uint8Array, type: string): boolean {
  if (type === 'image/gif') return true;
  if (type === 'image/webp') {
    // VP8X chunk with animation flag
    return data.length > 21 && data[12] === 0x56 && data[13] === 0x50 && data[14] === 0x38 && data[15] === 0x58 && (data[20] & 0x02) !== 0;
  }
  if (type === 'image/png') {
    // APNG has an acTL chunk before IDAT
    for (let i = 8; i + 8 < Math.min(data.length, 4096); i++) {
      if (data[i] === 0x61 && data[i + 1] === 0x63 && data[i + 2] === 0x54 && data[i + 3] === 0x4c) return true;
    }
  }
  return false;
}

// ------------------------------------------------------------------------------------------------
// Video / audio probing

export function probeMedia(
  data: Uint8Array,
  type: string
): Promise<{ width?: number; height?: number; durationMs?: number }> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(new Blob([data as BlobPart], { type: playbackMime(type) }));
    const el = document.createElement(isVideo(type) ? 'video' : 'audio') as HTMLVideoElement;
    let done = false;
    const finish = (r: { width?: number; height?: number; durationMs?: number }) => {
      if (done) return;
      done = true;
      URL.revokeObjectURL(url);
      el.removeAttribute('src');
      el.load();
      resolve(r);
    };
    el.preload = 'metadata';
    el.muted = true;
    el.onloadedmetadata = () =>
      finish({
        width: (el as HTMLVideoElement).videoWidth || undefined,
        height: (el as HTMLVideoElement).videoHeight || undefined,
        durationMs: Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : undefined,
      });
    el.onerror = () => finish({});
    setTimeout(() => finish({}), 5000);
    el.src = url;
  });
}

// ------------------------------------------------------------------------------------------------

export type PreparedFile = OutgoingFile & { notes: Array<string> };

/** Prepares a user-picked file for sending (metadata stripping, dimensions, size checks). */
export async function prepareFile(file: Blob & { name?: string }, opts: { stripMetadata: boolean; voice?: boolean }): Promise<PreparedFile> {
  let data: Uint8Array = new Uint8Array(await file.arrayBuffer());
  const declared = (file.type || '').toLowerCase();
  let contentType = sniffMime(data, declared || 'application/octet-stream');
  if (contentType === 'application/octet-stream' && declared) contentType = declared;
  const notes: Array<string> = [];
  let width: number | undefined;
  let height: number | undefined;
  let durationMs: number | undefined;
  let fileName = file.name || undefined;

  if (isImage(contentType) && canDisplayImage(contentType)) {
    const animated = isAnimated(data, contentType);
    if (opts.stripMetadata && !animated && contentType !== 'image/bmp') {
      try {
        const keepPng = contentType === 'image/png' || contentType === 'image/webp';
        const r = await reencodeImage(data, contentType, 4096, keepPng ? 'image/png' : 'image/jpeg', 0.9);
        // PNG re-encoding of large photos can explode in size; fall back to JPEG then
        const final =
          keepPng && r.data.length > Math.max(data.length * 1.5, 2_000_000)
            ? await reencodeImage(data, contentType, 4096, 'image/jpeg', 0.9)
            : r;
        data = final.data;
        width = final.width;
        height = final.height;
        if (final.contentType !== contentType && fileName) fileName = fileName.replace(/\.[^.]+$/, final.contentType === 'image/png' ? '.png' : '.jpg');
        contentType = final.contentType;
        notes.push('metadata removed');
      } catch {
        const d = await imageDimensions(data, contentType);
        width = d?.width;
        height = d?.height;
      }
    } else {
      const d = await imageDimensions(data, contentType);
      width = d?.width;
      height = d?.height;
    }
  } else if (isVideo(contentType) || (isAudio(contentType) && !opts.voice)) {
    if (opts.stripMetadata && (contentType === 'video/mp4' || contentType === 'video/quicktime' || contentType === 'audio/mp4')) {
      data = data.slice();
      const n = stripMp4Metadata(data);
      if (n) notes.push(`${n} metadata block${n > 1 ? 's' : ''} removed`);
    }
    const p = await probeMedia(data, contentType);
    width = p.width;
    height = p.height;
    durationMs = p.durationMs;
  }
  if (data.length > MAX_ATTACHMENT_BYTES) {
    throw new Error(`"${fileName ?? 'file'}" is too large (max 10 MB)`);
  }
  return { data, contentType, fileName, width, height, durationMs, voice: opts.voice, notes };
}

/** Profile pictures: square-cropped, max 600px (same resolution the official clients keep). */
export async function prepareAvatar(file: Blob): Promise<{ data: Uint8Array; contentType: string }> {
  const bmp = await decodeImage(file);
  const side = Math.min(bmp.width, bmp.height);
  const out = Math.min(600, side);
  const canvas = makeCanvas(out, out);
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
  bmp.close();
  const blob = await canvasToBlob(canvas, 'image/webp', 0.9).catch(() => canvasToBlob(canvas, 'image/jpeg', 0.9));
  return { data: new Uint8Array(await blob.arrayBuffer()), contentType: blob.type || 'image/jpeg' };
}
