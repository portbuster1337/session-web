// libsession config messages, ported from libsession-util v0.7.5 src/config.cpp (ConfigMessage /
// MutableConfigMessage): parsing with the same validation rules, serialization, increments with
// lagged diffs, and the merge of concurrent configs. Used for the user configs (profile, contacts,
// conversation info, groups) that every Session client keeps in sync through the user's swarm.
import { BtDict, BtError, BtValue, btDecode, btEncode } from './bt';
import { bytesEqual } from './bytes';
import { sodium } from './sodium';

/** libsession DEFAULT_DIFF_LAGS (config_lags() of the user configs) */
export const DEFAULT_LAG = 5;

export class ConfigParseError extends Error {}

export type Lagged = { seqno: number; hash: Uint8Array; diff: BtDict };

export type ConfigMsg = {
  seqno: number;
  /** blake2b-32 of the serialized message (not kept up to date for mutable messages) */
  hash: Uint8Array;
  data: BtDict;
  /** ascending by (seqno, hash) */
  lagged: Array<Lagged>;
  diff: BtDict;
  /** top-level keys this version does not know, kept as-is */
  unknown: BtDict;
  /** present for a mutable message: the data it started from (its diff is computed against it) */
  orig?: BtDict;
  lag: number;
};

const ZERO_HASH = new Uint8Array(32);

export function blake2b32(data: Uint8Array): Uint8Array {
  return sodium().crypto_generichash(32, data, null);
}

export function cmpBytes(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

function cmpSeqHash(a: { seqno: number; hash: Uint8Array }, b: { seqno: number; hash: Uint8Array }): number {
  return a.seqno - b.seqno || cmpBytes(a.hash, b.hash);
}

type Scalar = number | Uint8Array;

function isScalar(v: BtValue | undefined): v is Scalar {
  return typeof v === 'number' || v instanceof Uint8Array;
}

/** libsession set ordering: integers before strings, then natural order */
export function cmpScalar(a: Scalar, b: Scalar): number {
  if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : a > b ? 1 : 0;
  if (typeof a === 'number') return -1;
  if (typeof b === 'number') return 1;
  return cmpBytes(a, b);
}

export function cloneDict(d: BtDict): BtDict {
  const out: BtDict = new Map();
  for (const [k, v] of d) out.set(k, cloneValue(v));
  return out;
}

function cloneValue(v: BtValue): BtValue {
  if (v instanceof Map) return cloneDict(v);
  if (Array.isArray(v)) return v.map(cloneValue);
  return v;
}

export function dictEqual(a: BtDict, b: BtDict): boolean {
  return bytesEqual(btEncode(a), btEncode(b));
}

// ---------------------------------------------------------------------------------- validation

/** libsession parse_data: sorted keys, no empty nested dicts/sets, sets of sorted unique scalars */
function checkData(d: BtDict, topLevel: boolean) {
  if (!topLevel && d.size === 0) throw new ConfigParseError('Data contains an unpruned, empty dict');
  for (const v of d.values()) {
    if (v instanceof Map) checkData(v, false);
    else if (Array.isArray(v)) {
      if (!v.length) throw new ConfigParseError('Data contains an unpruned, empty set');
      for (let i = 0; i < v.length; i++) {
        const x = v[i];
        if (!isScalar(x)) throw new ConfigParseError('Data contains a set with a non-scalar value');
        if (i > 0) {
          const c = cmpScalar(v[i - 1] as Scalar, x);
          if (c === 0) throw new ConfigParseError('Data contains a set with duplicates');
          if (c > 0) throw new ConfigParseError('Data contains an unsorted set');
        }
      }
    } else if (!isScalar(v)) throw new ConfigParseError('Data contains invalid bencoded value type');
  }
}

/** libsession load_diff */
function checkDiff(d: BtDict) {
  for (const [k, v] of d) {
    if (v instanceof Uint8Array) {
      if (!(v.length === 0 || (v.length === 1 && v[0] === 0x2d))) throw new ConfigParseError(`config diff contains invalid dict pair ${k}`);
    } else if (Array.isArray(v)) {
      if (v.length !== 2) throw new ConfigParseError(`config diff contains invalid set at ${k}: expected 2 elements`);
      for (const sub of v) {
        if (!Array.isArray(sub)) throw new ConfigParseError(`config diff contains invalid set at ${k}: expected 2 sub-lists`);
        for (let i = 0; i < sub.length; i++) {
          if (!isScalar(sub[i])) throw new ConfigParseError('invalid config set elements: only ints/strings permitted');
          if (i > 0 && cmpScalar(sub[i - 1] as Scalar, sub[i] as Scalar) >= 0) throw new ConfigParseError('invalid config set elements: unsorted');
        }
      }
    } else if (v instanceof Map) checkDiff(v);
    else throw new ConfigParseError(`invalid diff value at ${k}`);
  }
}

// ------------------------------------------------------------------------------- parse/serialize

/** libsession ConfigMessage(serialized, ...) without a verifier (user configs are not signed) */
export function parseConfig(serialized: Uint8Array, lag = DEFAULT_LAG): ConfigMsg {
  let top: BtValue;
  try {
    top = btDecode(serialized, { sortedKeys: true });
  } catch (e) {
    throw new ConfigParseError(`Failed to parse config file: ${(e as BtError).message}`);
  }
  if (!(top instanceof Map)) throw new ConfigParseError('Failed to parse config file: not a dict');
  const keys = [...top.keys()];
  if (keys[0] !== '#' || typeof top.get('#') !== 'number') throw new ConfigParseError('Invalid config: first key must be "#"');
  const seqno = top.get('#') as number;
  const data = top.get('&');
  if (!(data instanceof Map)) throw new ConfigParseError('Invalid config: "&" data dict not found');
  checkData(data, true);
  const unknown: BtDict = new Map();
  const lagged: Array<Lagged> = [];
  let diff: BtDict = new Map();
  for (const k of keys) {
    const v = top.get(k) as BtValue;
    if (k === '#' || k === '&') continue;
    if (k === '<') {
      if (!Array.isArray(v)) throw new ConfigParseError('Invalid config: lagged diffs must be a list');
      for (const row of v) {
        if (!Array.isArray(row) || typeof row[0] !== 'number') throw new ConfigParseError('Invalid lagged diff');
        const ls = row[0];
        if (ls >= seqno) throw new ConfigParseError('Data contains lagged seqno >= current seqno');
        if (ls <= seqno - lag) continue; // too old: dropped (and not validated further), like libsession
        const lh = row[1];
        if (!(lh instanceof Uint8Array) || lh.length !== 32) throw new ConfigParseError('Data contains invalid lagged diff data: hash must be 32 bytes');
        const entry = { seqno: ls, hash: lh };
        if (lagged.length && cmpSeqHash(entry, lagged[lagged.length - 1]) <= 0) throw new ConfigParseError('Data contained unsorted or duplicate lagged diff rows');
        const ld = row[2];
        if (!(ld instanceof Map)) throw new ConfigParseError('Invalid lagged diff');
        checkDiff(ld);
        if (row.length !== 3) throw new ConfigParseError('Data contains invalid lagged diff tuple: expected 3 elements');
        lagged.push({ ...entry, diff: ld });
      }
      continue;
    }
    if (k === '=') {
      if (!(v instanceof Map)) throw new ConfigParseError('Invalid config diff');
      checkDiff(v);
      diff = v;
      continue;
    }
    if (k === '~') {
      if (!(v instanceof Uint8Array) || v.length !== 64) throw new ConfigParseError('Config signature is invalid (not 64B)');
      continue; // no verifier: the signature is not kept
    }
    if (k > '~') throw new ConfigParseError('Invalid config: dict has invalid key(s) after "~"');
    unknown.set(k, v);
  }
  return { seqno, hash: blake2b32(serialized), data, lagged, diff, unknown, lag };
}

/** libsession prune_: removes empty dicts and sets below the top level; true if anything was removed */
export function pruneDict(d: BtDict): boolean {
  let removed = false;
  for (const [k, v] of [...d]) {
    if (v instanceof Map) {
      if (pruneDict(v)) removed = true;
      if (v.size === 0) {
        d.delete(k);
        removed = true;
      }
    } else if (Array.isArray(v) && v.length === 0) {
      d.delete(k);
      removed = true;
    }
  }
  return removed;
}

const EMPTY = new Uint8Array(0);
const DASH = new Uint8Array([0x2d]);

function setDiff(o: Array<BtValue>, n: Array<BtValue>): BtValue | null {
  const added = n.filter(x => !o.some(y => cmpScalar(x as Scalar, y as Scalar) === 0));
  const removed = o.filter(x => !n.some(y => cmpScalar(x as Scalar, y as Scalar) === 0));
  return added.length || removed.length ? [added, removed] : null;
}

function kindOf(v: BtValue): 'd' | 's' | 'v' {
  return v instanceof Map ? 'd' : Array.isArray(v) ? 's' : 'v';
}

/** libsession diff_impl(old, new): null when nothing changed */
export function diffDicts(old: BtDict, next: BtDict): BtDict | null {
  const df: BtDict = new Map();
  const keys = [...new Set([...old.keys(), ...next.keys()])].sort();
  for (const k of keys) {
    const o = old.get(k);
    const n = next.get(k);
    if (n === undefined) {
      if (o instanceof Map) df.set(k, diffDicts(o, new Map()) ?? new Map());
      else if (Array.isArray(o)) df.set(k, [[], [...o]]);
      else df.set(k, DASH);
      continue;
    }
    if (o !== undefined && kindOf(o) === kindOf(n)) {
      if (o instanceof Map) {
        const sub = diffDicts(o, n as BtDict);
        if (sub) df.set(k, sub);
      } else if (Array.isArray(o)) {
        const sub = setDiff(o, n as Array<BtValue>);
        if (sub) df.set(k, sub);
      } else if (cmpScalar(o as Scalar, n as Scalar) !== 0) df.set(k, EMPTY);
      continue;
    }
    // new key, or the fundamental type changed (which implicitly removes the old value)
    if (n instanceof Map) df.set(k, diffDicts(new Map(), n) ?? new Map());
    else if (Array.isArray(n)) df.set(k, [[...n], []]);
    else df.set(k, EMPTY);
  }
  return df.size ? df : null;
}

function insertScalar(set: Array<BtValue>, v: Scalar) {
  let i = 0;
  while (i < set.length && cmpScalar(set[i] as Scalar, v) < 0) i++;
  if (i < set.length && cmpScalar(set[i] as Scalar, v) === 0) return;
  set.splice(i, 0, v);
}

/** libsession apply_diff: applies `diff` to `data`, taking the values from `source` */
export function applyDiff(data: BtDict, diff: BtDict, source: BtDict) {
  for (const [k, v] of diff) {
    const src = source.get(k);
    const scalarDiff = v instanceof Uint8Array;
    const setD = Array.isArray(v);
    const dictD = v instanceof Map;
    if (src === undefined || (scalarDiff && !isScalar(src)) || (setD && !Array.isArray(src)) || (dictD && !(src instanceof Map))) {
      data.delete(k);
      continue;
    }
    if (scalarDiff) {
      if (v.length === 1 && v[0] === 0x2d) data.delete(k);
      else if (v.length === 0) data.set(k, src);
      else throw new ConfigParseError(`Invalid diff value to apply at key ${k}: expected '' or '-'`);
    } else if (dictD) {
      let sub = data.get(k);
      if (!(sub instanceof Map)) {
        sub = new Map();
        data.set(k, sub);
      }
      applyDiff(sub, v, src as BtDict);
    } else if (setD) {
      let el = data.get(k);
      if (!Array.isArray(el)) {
        el = [];
        data.set(k, el);
      }
      const [added, removed] = v as [Array<BtValue>, Array<BtValue>];
      for (const a of added) {
        if (!isScalar(a)) throw new ConfigParseError('Invalid set diff added value: expected int or scalar');
        insertScalar(el, a);
      }
      for (const r of removed) {
        if (!isScalar(r)) throw new ConfigParseError('Invalid set diff removed value: expected int or scalar');
        const i = el.findIndex(x => cmpScalar(x as Scalar, r) === 0);
        if (i >= 0) el.splice(i, 1);
      }
    } else throw new ConfigParseError(`Invalid diff value type to apply at key ${k}`);
  }
}

/** The diff a message carries: for a mutable message, against the data it started from. */
export function currentDiff(m: ConfigMsg): BtDict {
  if (!m.orig) return m.diff;
  pruneDict(m.data);
  return diffDicts(m.orig, m.data) ?? new Map();
}

/** libsession ConfigMessage::serialize (user configs are never signed) */
export function serializeConfig(m: ConfigMsg): Uint8Array {
  const diff = currentDiff(m);
  const top: BtDict = new Map(m.unknown);
  top.set('#', m.seqno);
  top.set('&', m.data);
  top.set(
    '<',
    m.lagged.filter(l => !(l.seqno <= m.seqno - m.lag || l.seqno >= m.seqno)).map(l => [l.seqno, l.hash, l.diff])
  );
  top.set('=', diff);
  return btEncode(top);
}

/** A new, empty config (seqno 0). */
export function emptyConfig(lag = DEFAULT_LAG): ConfigMsg {
  const m: ConfigMsg = { seqno: 0, hash: ZERO_HASH, data: new Map(), lagged: [], diff: new Map(), unknown: new Map(), lag };
  m.hash = blake2b32(serializeConfig(m));
  return m;
}

/**
 * libsession MutableConfigMessage(m, increment_seqno): the next seqno, carrying the previous
 * message's diff as a lagged diff; its own changes are tracked against a copy of the data.
 */
export function incrementConfig(m: ConfigMsg): ConfigMsg {
  let hash = m.hash;
  let diff = m.diff;
  if (m.orig) {
    diff = currentDiff(m);
    hash = blake2b32(serializeConfig(m));
  }
  const old = m.seqno;
  const lagged = m.lagged.filter(l => l.seqno > old - m.lag && l.seqno < old);
  lagged.push({ seqno: old, hash, diff });
  const data = cloneDict(m.data);
  return { seqno: old + 1, hash: ZERO_HASH, data, lagged, diff: new Map(), unknown: cloneDict(m.unknown), orig: cloneDict(data), lag: m.lag };
}

export type MergeResult = {
  msg: ConfigMsg;
  /** index of the config that already contained all the others (not merged); null if merged */
  unmerged: number | null;
};

/**
 * libsession ConfigMessage(serialized_confs, ...) and, with `mutable`, MutableConfigMessage(...):
 * drops redundant and too old configs; if one config contains all others it is used as-is,
 * otherwise the diffs of all of them are replayed on top of the newest.
 *
 * Like libsession, `unmerged` counts only the configs that parsed (see ConfigBase._merge).
 */
export function mergeConfigs(serialized: Array<Uint8Array>, lag: number, mutable: boolean, onError?: (index: number, e: Error) => void): MergeResult {
  const confs: Array<{ m: ConfigMsg; redundant: boolean }> = [];
  serialized.forEach((s, i) => {
    try {
      confs.push({ m: parseConfig(s, lag), redundant: false });
    } catch (e) {
      onError?.(i, e as Error);
    }
  });
  if (!confs.length) throw new ConfigParseError('Config initialization failed: no valid config messages given');
  let maxSeqno = -Infinity;
  for (let i = 0; i < confs.length; i++) {
    const c = confs[i];
    if (c.m.seqno > maxSeqno) maxSeqno = c.m.seqno;
    for (let j = 0; !c.redundant && j < confs.length; j++) {
      if (i === j) continue;
      const o = confs[j].m;
      if (o.lagged.some(l => l.seqno === c.m.seqno && bytesEqual(l.hash, c.m.hash))) c.redundant = true;
      else if (j < i && o.seqno === c.m.seqno && bytesEqual(o.hash, c.m.hash)) c.redundant = true;
    }
  }
  for (const c of confs) if (c.m.seqno + lag <= maxSeqno) c.redundant = true;
  const good = confs.filter(c => !c.redundant);
  if (good.length === 1) {
    const i = confs.findIndex(c => !c.redundant);
    const m = confs[i].m;
    return { msg: mutable ? incrementConfig(m) : m, unmerged: i };
  }
  good.sort((a, b) => cmpSeqHash(b.m, a.m));
  const data = cloneDict(good[0].m.data);
  // replay all diffs (oldest first); for a common ancestor the diff from the newest config wins
  const replay: Array<{ seqno: number; hash: Uint8Array; source: BtDict; diff: BtDict }> = [];
  const add = (sh: { seqno: number; hash: Uint8Array }, source: BtDict, diff: BtDict) => {
    if (!replay.some(r => r.seqno === sh.seqno && bytesEqual(r.hash, sh.hash))) replay.push({ ...sh, source, diff });
  };
  for (const { m } of good) {
    add(m, m.data, m.diff);
    for (const l of m.lagged) add(l, m.data, l.diff);
  }
  replay.sort(cmpSeqHash);
  const lagged: Array<Lagged> = [];
  for (const r of replay) {
    applyDiff(data, r.diff, r.source);
    lagged.push({ seqno: r.seqno, hash: r.hash, diff: r.diff });
  }
  pruneDict(data);
  const msg: ConfigMsg = { seqno: maxSeqno + 1, hash: ZERO_HASH, data, lagged, diff: new Map(), unknown: new Map(), lag };
  msg.hash = blake2b32(serializeConfig(msg));
  if (mutable) msg.orig = cloneDict(data);
  return { msg, unmerged: null };
}

/**
 * libsession MutableConfigMessage(ConfigMessage&&, retain_seqno) from a plain message: note that,
 * exactly like libsession, its changes are then tracked against an *empty* dict.
 */
export function mutableRetainingSeqno(m: ConfigMsg): ConfigMsg {
  if (m.orig) return m;
  return { ...m, orig: new Map() };
}
