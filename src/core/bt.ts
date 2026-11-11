// Minimal bencode ("bt") decoder/encoder, as used by libsession configs and onion v4 responses.
import { fromUtf8, utf8 } from './bytes';

export type BtValue = number | Uint8Array | Array<BtValue> | BtDict;
/** dict keys are kept as latin1 "binary strings" because some keys are raw bytes (e.g. session ids) */
export type BtDict = Map<string, BtValue>;

export class BtError extends Error {}

function latin1(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

export function latin1ToBytes(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

/** `sortedKeys`: reject dicts whose keys are not strictly increasing (as libsession's config parser does) */
export function btDecode(data: Uint8Array, opts: { sortedKeys?: boolean } = {}): BtValue {
  let pos = 0;
  const readInt = (end: number): number => {
    const s = latin1(data.subarray(pos, end));
    if (!/^-?\d+$/.test(s)) throw new BtError(`invalid bt integer "${s}"`);
    return Number(s);
  };
  const parse = (depth: number): BtValue => {
    if (depth > 64) throw new BtError('bt nesting too deep');
    if (pos >= data.length) throw new BtError('unexpected end of bt data');
    const c = data[pos];
    if (c === 0x69 /* i */) {
      const end = data.indexOf(0x65 /* e */, pos);
      if (end < 0) throw new BtError('unterminated bt integer');
      pos++;
      const v = readInt(end);
      pos = end + 1;
      return v;
    }
    if (c === 0x6c /* l */) {
      pos++;
      const out: Array<BtValue> = [];
      while (data[pos] !== 0x65) {
        if (pos >= data.length) throw new BtError('unterminated bt list');
        out.push(parse(depth + 1));
      }
      pos++;
      return out;
    }
    if (c === 0x64 /* d */) {
      pos++;
      const out: BtDict = new Map();
      let prev: string | null = null;
      while (data[pos] !== 0x65) {
        if (pos >= data.length) throw new BtError('unterminated bt dict');
        const k = parse(depth + 1);
        if (!(k instanceof Uint8Array)) throw new BtError('bt dict key is not a string');
        const key = latin1(k);
        if (opts.sortedKeys && prev !== null && key <= prev) throw new BtError('bt dict keys are not correctly ordered');
        prev = key;
        out.set(key, parse(depth + 1));
      }
      pos++;
      return out;
    }
    if (c >= 0x30 && c <= 0x39) {
      const colon = data.indexOf(0x3a /* : */, pos);
      if (colon < 0) throw new BtError('invalid bt string');
      const len = readInt(colon);
      const start = colon + 1;
      if (start + len > data.length) throw new BtError('bt string exceeds data');
      pos = start + len;
      return data.slice(start, start + len);
    }
    throw new BtError(`invalid bt type byte 0x${c.toString(16)}`);
  };
  const v = parse(0);
  if (pos !== data.length) throw new BtError('trailing data after bt value');
  return v;
}

/** Decodes a bt value that may be followed by more data; returns the value and bytes consumed. */
export function btDecodePrefix(data: Uint8Array): { value: BtValue; length: number } {
  for (let end = 1; end <= data.length; end++) {
    // simple approach: try progressively; only used for tiny inputs
    try {
      return { value: btDecode(data.subarray(0, end)), length: end };
    } catch {
      /* keep going */
    }
  }
  throw new BtError('no complete bt value');
}

export function btEncode(v: BtValue | string): Uint8Array {
  const parts: Array<Uint8Array> = [];
  const enc = (x: BtValue | string) => {
    if (typeof x === 'number') {
      parts.push(utf8(`i${Math.trunc(x)}e`));
    } else if (typeof x === 'string') {
      const b = utf8(x);
      parts.push(utf8(`${b.length}:`), b);
    } else if (x instanceof Uint8Array) {
      parts.push(utf8(`${x.length}:`), x);
    } else if (Array.isArray(x)) {
      parts.push(utf8('l'));
      x.forEach(enc);
      parts.push(utf8('e'));
    } else {
      parts.push(utf8('d'));
      for (const k of [...x.keys()].sort()) {
        const kb = latin1ToBytes(k);
        parts.push(utf8(`${kb.length}:`), kb);
        enc(x.get(k) as BtValue);
      }
      parts.push(utf8('e'));
    }
  };
  enc(v);
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function btStr(v: BtValue | undefined): string | undefined {
  return v instanceof Uint8Array ? fromUtf8(v) : undefined;
}

export function btBytes(v: BtValue | undefined): Uint8Array | undefined {
  return v instanceof Uint8Array ? v : undefined;
}

export function btInt(v: BtValue | undefined): number {
  return typeof v === 'number' ? v : 0;
}

export function btDict(v: BtValue | undefined): BtDict | undefined {
  return v instanceof Map ? v : undefined;
}
