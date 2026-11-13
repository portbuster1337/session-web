// The four user configs every Session client keeps in sync through the user's own swarm
// (namespaces 2..5): UserProfile, Contacts, ConvoInfoVolatile and UserGroups.
//
// `UserConfig` is libsession-util v0.7.5 ConfigBase (src/config/base.cpp): merging incoming config
// messages (incl. multipart and the legacy protobuf wrapping), the dirty/waiting/clean states,
// push (pad, encrypt, protobuf wrap or multipart split), obsolete hashes and confirm_pushed.
// The field accessors below follow libsession's per-type code (contacts.cpp, user_profile.cpp,
// convo_info_volatile.cpp, user_groups.cpp) and the libsession_util_nodejs wrappers that Session
// Desktop calls (e.g. how priorities, profile timestamps and created times are set).
import { decompress as zstdDecompress } from 'fzstd';
import { BtDict, BtValue, btDecode, btEncode } from './bt';
import { bytesEqual, concat, fromBase64, fromHex, toBase64, toHex, utf8 } from './bytes';
import {
  ConfigMsg,
  DEFAULT_LAG,
  blake2b32,
  cloneDict,
  dictEqual,
  emptyConfig,
  incrementConfig,
  mergeConfigs,
  mutableRetainingSeqno,
  parseConfig,
  pruneDict,
  serializeConfig,
} from './configMessage';
import { configDecrypt, configEncrypt, tryUnwrapProtobuf } from './config';
import type { Identity } from './keys';
import { SessionProtos, WebSocketProtos } from './proto';
import { encryptForRecipientDeterministic } from './protocol';
import { sodium } from './sodium';
import { canonicalBaseUrl, canonicalRoom } from './sogs';

export type UserConfigNs = 2 | 3 | 4 | 5;
export const USER_CONFIG_NAMESPACES: ReadonlyArray<UserConfigNs> = [2, 3, 4, 5];

const DOMAIN: Record<UserConfigNs, string> = { 2: 'UserProfile', 3: 'Contacts', 4: 'ConvoInfoVolatile', 5: 'UserGroups' };
const KIND: Record<UserConfigNs, number> = {
  2: SessionProtos.SharedConfigMessage.Kind.USER_PROFILE,
  3: SessionProtos.SharedConfigMessage.Kind.CONTACTS,
  4: SessionProtos.SharedConfigMessage.Kind.CONVO_INFO_VOLATILE,
  5: SessionProtos.SharedConfigMessage.Kind.USER_GROUPS,
};

/** session::config MAX_MESSAGE_SIZE: the storage server's limit */
export const MAX_MESSAGE_SIZE = 76_800;
const MAX_MULTIPART_SIZE = 5_000_000;
const ENCRYPT_DATA_OVERHEAD = 40;
const MULTIPART_ENCODE_OVERHEAD = 1 + 2 + 3 + 32 + 2 + 1 + 2 + 1 + 6;
const MULTIPART_MAX_WAIT = 7 * 24 * 3600_000;
const MULTIPART_MAX_REMEMBER = 14 * 24 * 3600_000;
/** ConvoInfoVolatile PRUNE_LOW / PRUNE_HIGH */
const PRUNE_LOW = 30 * 24 * 3600_000;
const PRUNE_HIGH = 45 * 24 * 3600_000;

export const enum ConfigState {
  Clean = 0,
  Dirty = 1,
  Waiting = 2,
}

type Part = { index: number; id: string; data: Uint8Array };
type Partials = { done: boolean; size: number; parts: Array<Part>; expiry: number };

export type ConfigDump = {
  state: number;
  /** serialized config message (base64) */
  msg: string;
  /** for a modified (mutable) message: the data its changes are tracked against (base64 bt) */
  orig?: string;
  curr: Array<string>;
  old: Array<string>;
  mp?: Array<[string, { done: boolean; size: number; expiry: number; parts: Array<[number, string, string]> }]>;
};

export type PushData = { seqno: number; messages: Array<Uint8Array>; obsolete: Array<string> };

/** libsession pad_message: prefix zero padding up to padded_size() */
export function padConfigMessage(msg: Uint8Array): Uint8Array {
  const s2 = msg.length + ENCRYPT_DATA_OVERHEAD;
  const chunk = s2 < 5120 ? 256 : s2 < 20480 ? 1024 : s2 < 40960 ? 2048 : 5120;
  const target = Math.ceil(s2 / chunk) * chunk - ENCRYPT_DATA_OVERHEAD;
  return target > msg.length ? concat(new Uint8Array(target - msg.length), msg) : msg;
}

/** libsession protos::wrap_config: the encrypted config inside the legacy message envelope */
export function wrapConfig(us: Identity, encrypted: Uint8Array, seqno: number, ns: UserConfigNs): Uint8Array {
  const content = SessionProtos.Content.encode({ sharedConfigMessage: { kind: KIND[ns], seqno, data: encrypted } }).finish();
  const sealed = encryptForRecipientDeterministic(us.edSk, us.xPk, concat(content, new Uint8Array([0x80])));
  const envelope = SessionProtos.Envelope.encode({ type: SessionProtos.Envelope.Type.SESSION_MESSAGE, timestamp: 1, content: sealed }).finish();
  return WebSocketProtos.WebSocketMessage.encode({
    type: WebSocketProtos.WebSocketMessage.Type.REQUEST,
    request: { verb: '', path: '', body: envelope, requestId: 0 },
  }).finish();
}

function stripPrefixPadding(plain: Uint8Array): Uint8Array {
  let i = 0;
  while (i < plain.length && plain[i] === 0) i++;
  return i > 0 && i < plain.length ? plain.subarray(i) : plain;
}

function setsEqual(a: Set<string>, b: Set<string>) {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

/** One user config: libsession ConfigBase for namespace 2, 3, 4 or 5. */
export class UserConfig {
  msg: ConfigMsg;
  state: ConfigState = ConfigState.Clean;
  /** storage hashes of the message(s) holding the current config */
  curr = new Set<string>();
  /** hashes made obsolete by merges/pushes, deleted from the swarm with the next push */
  old = new Set<string>();
  needsDump = false;
  private multiparts = new Map<string, Partials>();
  readonly domain: string;
  private readonly key: Uint8Array;

  constructor(
    private readonly us: Identity,
    readonly ns: UserConfigNs,
    dump?: ConfigDump | null,
    private readonly clock: () => number = Date.now
  ) {
    this.domain = DOMAIN[ns];
    this.key = us.seed.subarray(0, 32);
    this.msg = emptyConfig(DEFAULT_LAG);
    if (dump) {
      try {
        const m = parseConfig(fromBase64(dump.msg), DEFAULT_LAG);
        if (dump.orig) {
          const o = btDecode(fromBase64(dump.orig));
          if (o instanceof Map) m.orig = o;
        }
        this.msg = m;
        this.state = dump.state === 1 ? ConfigState.Dirty : dump.state === 2 ? ConfigState.Waiting : ConfigState.Clean;
        if (this.state !== ConfigState.Clean && !m.orig) this.msg = mutableRetainingSeqno(m);
        this.curr = new Set(dump.curr);
        this.old = new Set(dump.old);
        for (const [h, p] of dump.mp ?? []) {
          this.multiparts.set(h, { done: p.done, size: p.size, expiry: p.expiry, parts: p.parts.map(([index, id, d]) => ({ index, id, data: fromBase64(d) })) });
        }
      } catch {
        // an unreadable dump: start over from the network copy
        this.msg = emptyConfig(DEFAULT_LAG);
        this.state = ConfigState.Clean;
      }
    }
  }

  get seqno() {
    return this.msg.seqno;
  }

  /** current (pruned) data; do not modify it, use update() */
  get data(): BtDict {
    return this.msg.data;
  }

  isDirty() {
    return this.state === ConfigState.Dirty;
  }

  needsPush() {
    return this.state !== ConfigState.Clean;
  }

  private setState(s: ConfigState) {
    if (this.state === ConfigState.Clean && this.curr.size) {
      for (const h of this.curr) this.old.add(h);
      this.curr.clear();
    }
    this.state = s;
    this.needsDump = true;
  }

  /** libsession ConfigBase::dirty(): the mutable message (a new seqno the first time) */
  private dirty(): ConfigMsg {
    if (this.state !== ConfigState.Dirty) {
      this.setState(ConfigState.Dirty);
      this.msg = incrementConfig(this.msg);
    } else this.needsDump = true;
    return this.msg;
  }

  /**
   * Changes the data. Like libsession's field assignments, the config only becomes dirty (and gets
   * a new seqno) if something actually changes.
   */
  update(fn: (data: BtDict) => void): boolean {
    const next = cloneDict(this.msg.data);
    fn(next);
    pruneDict(next);
    pruneDict(this.msg.data);
    if (dictEqual(next, this.msg.data)) return false;
    this.dirty().data = next;
    return true;
  }

  /** hashes of the messages that make up the config (whose TTL is extended) */
  activeHashes(): Array<string> {
    const out = new Set(this.curr);
    const now = this.clock();
    for (const p of this.multiparts.values()) if (!p.done && p.expiry > now) for (const part of p.parts) out.add(part.id);
    return [...out];
  }

  private expireMultiparts() {
    const now = this.clock();
    for (const [h, p] of this.multiparts) if (p.expiry < now) this.multiparts.delete(h);
  }

  /** libsession ConfigBase::_handle_multipart */
  private handleMultipart(id: string, message: Uint8Array): { accepted: boolean; completed?: { ids: Array<string>; data: Uint8Array } } {
    try {
      if (message.length > MAX_MESSAGE_SIZE) throw new Error('Invalid multi-part message: message part exceeds max message size');
      const l = btDecode(message.subarray(1));
      if (!Array.isArray(l) || l.length !== 4) throw new Error('Invalid multi-part message');
      const [h, idx, cnt, chunk] = l;
      if (!(h instanceof Uint8Array) || h.length !== 32) throw new Error('Invalid multi-part final message hash');
      if (!(idx instanceof Uint8Array) || idx.length !== 1 || !(cnt instanceof Uint8Array) || cnt.length !== 1) throw new Error('Invalid multi-part message part number encoding');
      const index = idx[0];
      const numParts = cnt[0];
      if (numParts <= 1 || index >= numParts) throw new Error('Invalid multi-part message part numbering');
      if (!(chunk instanceof Uint8Array) || !chunk.length) throw new Error('Invalid multi-part message with empty data');
      const key = toHex(h);
      let parts = this.multiparts.get(key);
      if (!parts) {
        parts = { done: false, size: 0, parts: [], expiry: 0 };
        this.multiparts.set(key, parts);
      }
      if (parts.done) return { accepted: true };
      if (!parts.parts.length) parts.size = numParts;
      else if (numParts !== parts.size) throw new Error('message size does not match previous parts');
      let i = 0;
      while (i < parts.parts.length && parts.parts[i].index < index) i++;
      if (i < parts.parts.length && parts.parts[i].index === index) return { accepted: true };
      parts.parts.splice(i, 0, { index, id, data: chunk });
      this.needsDump = true;
      if (parts.parts.length === parts.size) {
        const ids = parts.parts.map(p => p.id);
        let recombined = concat(...parts.parts.map(p => p.data));
        if (!bytesEqual(blake2b32(recombined), h)) throw new Error('recombined message hash does not match part hash');
        parts.done = true;
        parts.size = 0;
        parts.parts = [];
        parts.expiry = this.clock() + MULTIPART_MAX_REMEMBER;
        recombined = stripPrefixPadding(recombined);
        if (recombined[0] === 0x7a) {
          recombined = zstdDecompress(recombined.subarray(1));
          if (!recombined.length) throw new Error('decompression failed');
        }
        if (!recombined.length) throw new Error('recombined data is empty');
        if (recombined[0] !== 0x64) throw new Error('Recombined data has invalid/unsupported type');
        return { accepted: true, completed: { ids, data: recombined } };
      }
      parts.expiry = this.clock() + MULTIPART_MAX_WAIT;
      return { accepted: true };
    } catch {
      return { accepted: false };
    }
  }

  /**
   * libsession ConfigBase::merge: merges config messages retrieved from the swarm. Returns the
   * hashes of the messages that were accepted.
   */
  merge(configs: Array<{ hash: string; data: Uint8Array }>): Set<string> {
    const unwrapped = configs.map(({ hash, data }) => {
      const once = tryUnwrapProtobuf(data, this.us, this.ns);
      if (!once) return { hash, data };
      // some old client versions double-wrapped
      return { hash, data: tryUnwrapProtobuf(once, this.us, this.ns) ?? once };
    });
    const oldSeqno = this.msg.seqno;
    const allHashes: Array<Array<string>> = [];
    const allConfs: Array<Uint8Array> = [];
    let mine: Uint8Array | null = null;
    let mineLast = false;
    if (oldSeqno !== 0 || this.isDirty()) {
      mine = serializeConfig(this.msg);
      if (!this.curr.size) mineLast = true;
      else {
        allHashes.push([...this.curr]);
        allConfs.push(mine);
      }
    }
    const good = new Set<string>();
    for (const { hash, data } of unwrapped) {
      let plain: Uint8Array;
      try {
        plain = configDecrypt(data, this.key, this.domain);
      } catch {
        continue;
      }
      plain = stripPrefixPadding(plain);
      if (!plain.length) continue;
      if (plain[0] === 0x6d /* m */) {
        const { accepted, completed } = this.handleMultipart(hash, plain);
        if (accepted) good.add(hash);
        if (completed) {
          allHashes.push(completed.ids);
          allConfs.push(completed.data);
        }
        continue;
      }
      if (plain[0] === 0x7a /* z */) {
        try {
          plain = zstdDecompress(plain.subarray(1));
        } catch {
          continue;
        }
        if (!plain.length) continue;
      }
      if (plain[0] !== 0x64 /* d */) continue;
      good.add(hash);
      allHashes.push([hash]);
      allConfs.push(plain);
    }
    if (mineLast && mine) {
      allHashes.push([...this.curr]);
      allConfs.push(mine);
    }
    this.expireMultiparts();
    if (!allHashes.length) return good;

    const bad = new Set<number>();
    const wasDirty = this.isDirty();
    const merged = mergeConfigs(allConfs, DEFAULT_LAG, wasDirty, i => bad.add(i));
    const superconf = merged.unmerged;
    const superHashes = superconf !== null && superconf < allHashes.length ? new Set(allHashes[superconf]) : new Set<string>();
    const mineIndex = mineLast ? allHashes.length - 1 : 0;
    const superIsMine = superconf !== null && superconf === mineIndex;
    for (let i = 0; i < allHashes.length; i++) {
      if (i !== superconf && !bad.has(i) && allHashes[i].length && !setsEqual(superHashes, new Set(allHashes[i]))) {
        for (const h of allHashes[i]) this.old.add(h);
      }
    }
    if (merged.msg.seqno !== oldSeqno) {
      if (superconf === null) {
        // a merge conflict resolution: a new config that has to be pushed
        this.msg = wasDirty ? merged.msg : mutableRetainingSeqno(merged.msg);
        this.setState(ConfigState.Dirty);
      } else if (wasDirty && superIsMine && merged.msg.seqno === oldSeqno + 1) {
        // our pending changes already include everything
      } else {
        // adopt an incoming config as-is
        this.msg = wasDirty ? parseConfig(allConfs[superconf], DEFAULT_LAG) : merged.msg;
        this.setState(ConfigState.Clean);
        this.curr = new Set(allHashes[superconf]);
      }
    }
    for (let i = 0; i < allHashes.length; i++) {
      if (mine && i === mineIndex) continue;
      if (bad.has(i)) for (const h of allHashes[i]) good.delete(h);
    }
    this.needsDump = true;
    return good;
  }

  /** libsession ConfigBase::push (ConvoInfoVolatile first prunes stale entries, like libsession). */
  push(): PushData {
    if (this.ns === 4) volatilePruneStale(this, this.clock());
    const seqno = this.msg.seqno;
    // (libsession also zstd-compresses when that is smaller; compression is optional for readers)
    const msg = padConfigMessage(serializeConfig(this.msg));
    if (msg.length > MAX_MULTIPART_SIZE) throw new Error(`Config data is too large (${msg.length}B)`);
    const messages: Array<Uint8Array> = [];
    if (msg.length + ENCRYPT_DATA_OVERHEAD > MAX_MESSAGE_SIZE) {
      const finalHash = blake2b32(msg);
      const maxChunk = MAX_MESSAGE_SIZE - MULTIPART_ENCODE_OVERHEAD - ENCRYPT_DATA_OVERHEAD;
      const numParts = Math.ceil(msg.length / maxChunk);
      for (let index = 0; index * maxChunk < msg.length; index++) {
        const chunk = msg.subarray(index * maxChunk, Math.min(msg.length, (index + 1) * maxChunk));
        const part = concat(new Uint8Array([0x6d]), btEncode([finalHash, new Uint8Array([index]), new Uint8Array([numParts]), chunk]));
        messages.push(configEncrypt(part, this.key, this.domain));
      }
      this.multiparts.set(toHex(finalHash), { done: true, size: 0, parts: [], expiry: this.clock() + MULTIPART_MAX_REMEMBER });
    } else {
      let enc = configEncrypt(msg, this.key, this.domain);
      const wrapped = wrapConfig(this.us, enc, seqno, this.ns);
      // older clients need the wrapping, but they cannot read anything over the size limit anyway
      if (wrapped.length <= MAX_MESSAGE_SIZE) enc = wrapped;
      messages.push(enc);
    }
    if (this.isDirty()) this.setState(ConfigState.Waiting);
    const obsolete = [...this.old];
    this.old.clear();
    this.needsDump = true;
    return { seqno, messages, obsolete };
  }

  /** libsession ConfigBase::confirm_pushed */
  confirmPushed(seqno: number, hashes: Array<string>) {
    if (this.state === ConfigState.Waiting && seqno === this.msg.seqno) {
      this.setState(ConfigState.Clean);
      this.curr = new Set(hashes);
      this.needsDump = true;
    }
  }

  dump(): ConfigDump {
    this.expireMultiparts();
    this.needsDump = false;
    return {
      state: this.state,
      msg: toBase64(serializeConfig(this.msg)),
      orig: this.msg.orig ? toBase64(btEncode(this.msg.orig)) : undefined,
      curr: [...this.curr],
      old: [...this.old],
      mp: [...this.multiparts].map(([h, p]) => [h, { done: p.done, size: p.size, expiry: p.expiry, parts: p.parts.map(x => [x.index, x.id, toBase64(x.data)] as [number, string, string]) }]),
    };
  }
}

// ======================================================================= field helpers (internal.hpp)

function idKey(hexId: string): string {
  const b = fromHex(hexId);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}

function idFromKey(key: string): string {
  let hex = '';
  for (let i = 0; i < key.length; i++) hex += key.charCodeAt(i).toString(16).padStart(2, '0');
  return hex;
}

function int(d: BtDict, k: string): number {
  const v = d.get(k);
  return typeof v === 'number' ? v : 0;
}

function bytesOr(d: BtDict, k: string): Uint8Array {
  const v = d.get(k);
  return v instanceof Uint8Array ? v : new Uint8Array(0);
}

function subdict(d: BtDict, k: string): BtDict {
  let v = d.get(k);
  if (!(v instanceof Map)) {
    v = new Map();
    d.set(k, v);
  }
  return v;
}

function setFlag(d: BtDict, k: string, v: boolean) {
  if (v) d.set(k, 1);
  else d.delete(k);
}

function setPositiveInt(d: BtDict, k: string, v: number) {
  if (v > 0) d.set(k, Math.trunc(v));
  else d.delete(k);
}

function setNonzeroInt(d: BtDict, k: string, v: number) {
  if (v !== 0) d.set(k, Math.trunc(v));
  else d.delete(k);
}

function setNonemptyStr(d: BtDict, k: string, v: Uint8Array) {
  if (v.length) d.set(k, v);
  else d.delete(k);
}

function setPairIf(d: BtDict, cond: boolean, k1: string, v1: BtValue, k2: string, v2: BtValue) {
  if (cond) {
    d.set(k1, v1);
    d.set(k2, v2);
  } else {
    d.delete(k1);
    d.delete(k2);
  }
}

/** session::to_epoch_seconds: accepts seconds, milliseconds or microseconds */
function toEpochSeconds(t: number): number {
  return t > 9_000_000_000_000 ? Math.trunc(t / 1_000_000) : t > 9_000_000_000 ? Math.trunc(t / 1000) : t;
}

/** libsession_util_nodejs toPriority: pinning keeps an existing pin order */
export function toPriority(newPriority: number, current: number): number {
  return newPriority > 0 ? Math.max(current, 1) : newPriority;
}

/** session::utf8_truncate */
export function utf8Truncate(s: string | Uint8Array, maxBytes: number): Uint8Array {
  const b = typeof s === 'string' ? utf8(s) : s;
  if (b.length <= maxBytes) return b;
  let n = maxBytes;
  while (n > 0 && (b[n] & 0xc0) === 0x80) n--;
  return b.subarray(0, n);
}

const text = new TextDecoder();
function str(b: Uint8Array): string {
  return text.decode(b);
}

export type ProfilePic = { url: string; key: Uint8Array };

function validPic(p: ProfilePic | null | undefined): p is ProfilePic {
  return !!p && !!p.url && p.key.length === 32;
}

// ================================================================================ UserProfile

export type UserProfileInfo = {
  name?: string;
  pic: ProfilePic | null;
  profileUpdatedSeconds: number;
  /** Note to Self: <0 hidden, >0 pinned */
  ntsPriority: number;
  /** Note to Self disappearing messages (after send), seconds */
  ntsExpirySeconds: number;
};

export function profileGet(cfg: UserConfig): UserProfileInfo {
  const d = cfg.data;
  const t = int(d, 't');
  const T = int(d, 'T');
  const primary = t >= T;
  const url = bytesOr(d, primary ? 'p' : 'P');
  const key = bytesOr(d, primary ? 'q' : 'Q');
  const name = bytesOr(d, 'n');
  return {
    name: name.length ? str(name) : undefined,
    pic: url.length && key.length === 32 ? { url: str(url), key } : null,
    profileUpdatedSeconds: typeof d.get('t') === 'number' ? Math.max(t, typeof d.get('T') === 'number' ? T : 0) : 0,
    ntsPriority: int(d, '+'),
    ntsExpirySeconds: Math.max(0, int(d, 'e')),
  };
}

/** UserProfile::set_name (throws above 100 bytes, like libsession) */
export function profileSetName(cfg: UserConfig, name: string, nowSeconds: number): boolean {
  const b = utf8(name);
  if (b.length > 100) throw new Error('Invalid profile name: exceeds maximum length');
  return cfg.update(d => {
    const cur = bytesOr(d, 'n');
    if (cur.length && bytesEqual(cur, b)) return;
    setNonemptyStr(d, 'n', b);
    d.set(int(d, 't') >= int(d, 'T') ? 't' : 'T', nowSeconds);
  });
}

function setReuploadPicIn(d: BtDict, pic: ProfilePic | null, nowSeconds: number) {
  const url = utf8(pic?.url ?? '');
  const key = pic?.key ?? new Uint8Array(0);
  if (bytesEqual(bytesOr(d, 'P'), url) && bytesEqual(bytesOr(d, 'Q'), key)) return;
  setPairIf(d, url.length > 0 && key.length === 32, 'P', url, 'Q', key);
  d.set('T', nowSeconds);
}

/** UserProfile::set_profile_pic (a new picture; null removes it) */
export function profileSetPic(cfg: UserConfig, pic: ProfilePic | null, nowSeconds: number): boolean {
  const p = validPic(pic) ? pic : null;
  const url = utf8(p?.url ?? '');
  const key = p?.key ?? new Uint8Array(0);
  return cfg.update(d => {
    if (bytesEqual(bytesOr(d, 'p'), url) && bytesEqual(bytesOr(d, 'q'), key)) return;
    setPairIf(d, !!p, 'p', url, 'q', key);
    if (!p) setReuploadPicIn(d, null, nowSeconds);
    d.set('t', nowSeconds);
  });
}

/** UserProfile::set_reupload_profile_pic: the same picture uploaded again (file server expiry) */
export function profileSetReuploadPic(cfg: UserConfig, pic: ProfilePic | null, nowSeconds: number): boolean {
  return cfg.update(d => setReuploadPicIn(d, validPic(pic) ? pic : null, nowSeconds));
}

export function profileSetNtsPriority(cfg: UserConfig, priority: number): boolean {
  return cfg.update(d => setNonzeroInt(d, '+', toPriority(priority, int(d, '+'))));
}

export function profileSetNtsExpiry(cfg: UserConfig, seconds: number): boolean {
  return cfg.update(d => setPositiveInt(d, 'e', seconds));
}

/** UserProfile::get_blinded_msgreqs: "Community Message Requests", or null when never set */
export function profileGetBlindedMsgReqs(cfg: UserConfig): boolean | null {
  const v = cfg.data.get('M');
  return typeof v === 'number' ? v !== 0 : null;
}

/** UserProfile::set_blinded_msgreqs (null: unset); a change also dates the profile */
export function profileSetBlindedMsgReqs(cfg: UserConfig, value: boolean | null, nowSeconds: number): boolean {
  if (profileGetBlindedMsgReqs(cfg) === value) return false;
  return cfg.update(d => {
    if (value === null) d.delete('M');
    else d.set('M', value ? 1 : 0);
    d.set(int(d, 't') >= int(d, 'T') ? 't' : 'T', nowSeconds);
  });
}

// =================================================================================== Contacts

export type ExpirationModeName = 'off' | 'deleteAfterSend' | 'deleteAfterRead';

export type ContactInfo = {
  id: string;
  name: string;
  nickname: string;
  pic: ProfilePic | null;
  profileUpdatedSeconds: number;
  approved: boolean;
  approvedMe: boolean;
  blocked: boolean;
  priority: number;
  notifications: number;
  muteUntilSeconds: number;
  expirationMode: ExpirationModeName;
  expirationSeconds: number;
  createdSeconds: number;
};

/** contact_info::load */
function loadContact(id: string, d: BtDict | undefined): ContactInfo {
  const e = d ?? new Map();
  const url = bytesOr(e, 'p');
  const key = bytesOr(e, 'q');
  const notify = int(e, '@');
  const em = int(e, 'e');
  let mode: ExpirationModeName = em === 1 ? 'deleteAfterSend' : em === 2 ? 'deleteAfterRead' : 'off';
  let secs = 0;
  if (mode !== 'off') {
    secs = int(e, 'E');
    if (secs <= 0) {
      mode = 'off';
      secs = 0;
    }
  }
  return {
    id,
    name: str(bytesOr(e, 'n')),
    nickname: str(bytesOr(e, 'N')),
    pic: url.length && key.length === 32 ? { url: str(url), key } : null,
    profileUpdatedSeconds: int(e, 't'),
    approved: int(e, 'a') !== 0,
    approvedMe: int(e, 'A') !== 0,
    blocked: int(e, 'b') !== 0,
    priority: int(e, '+'),
    notifications: notify >= 0 && notify <= 3 ? (notify === 3 ? 1 : notify) : 0,
    muteUntilSeconds: toEpochSeconds(int(e, '!')),
    expirationMode: mode,
    expirationSeconds: secs,
    createdSeconds: toEpochSeconds(int(e, 'j')),
  };
}

/** Contacts::set */
function writeContact(e: BtDict, c: ContactInfo, nameBytes?: Uint8Array) {
  e.set('n', (nameBytes ?? utf8(c.name)).subarray(0, 100));
  setNonemptyStr(e, 'N', utf8(c.nickname).subarray(0, 100));
  setPairIf(e, validPic(c.pic), 'p', utf8(c.pic?.url ?? ''), 'q', c.pic?.key ?? new Uint8Array(0));
  setPositiveInt(e, 't', c.profileUpdatedSeconds);
  setFlag(e, 'a', c.approved);
  setFlag(e, 'A', c.approvedMe);
  setFlag(e, 'b', c.blocked);
  setNonzeroInt(e, '+', c.priority);
  setPositiveInt(e, '@', c.notifications === 3 ? 1 : c.notifications);
  setPositiveInt(e, '!', c.muteUntilSeconds);
  const mode = c.expirationMode === 'deleteAfterSend' ? 1 : c.expirationMode === 'deleteAfterRead' ? 2 : 0;
  setPairIf(e, mode !== 0 && c.expirationSeconds > 0, 'e', mode, 'E', c.expirationSeconds);
  setPositiveInt(e, 'j', c.createdSeconds);
}

export function contactsGet(cfg: UserConfig, id: string): ContactInfo | null {
  const e = (cfg.data.get('c') as BtDict | undefined)?.get(idKey(id));
  return e instanceof Map ? loadContact(id, e) : null;
}

export function contactsGetAll(cfg: UserConfig): Array<ContactInfo> {
  const c = cfg.data.get('c');
  if (!(c instanceof Map)) return [];
  const out: Array<ContactInfo> = [];
  for (const [k, v] of c) if (v instanceof Map && k.length === 33 && k.charCodeAt(0) === 0x05) out.push(loadContact(idFromKey(k), v));
  return out;
}

export type ContactSet = {
  id: string;
  name?: string;
  nickname?: string;
  approved: boolean;
  approvedMe: boolean;
  blocked: boolean;
  priority: number;
  expirationMode: ExpirationModeName;
  expirationSeconds: number;
  profileUpdatedSeconds: number;
  pic: ProfilePic | null;
  createdSeconds?: number;
};

/** ContactsConfigWrapper::set of libsession_util_nodejs (what Session Desktop calls on every commit) */
export function contactsSet(cfg: UserConfig, s: ContactSet, nowSeconds: number): boolean {
  if (!/^05[0-9a-f]{64}$/.test(s.id)) throw new Error('Invalid session ID');
  const nick = s.nickname ? utf8(s.nickname) : new Uint8Array(0);
  if (nick.length > 100) throw new Error('Invalid contact nickname: exceeds maximum length');
  return cfg.update(data => {
    const all = subdict(data, 'c');
    const key = idKey(s.id);
    const entry = all.get(key) instanceof Map ? (all.get(key) as BtDict) : new Map<string, BtValue>();
    const c = loadContact(s.id, entry);
    let nameBytes = bytesOr(entry, 'n');
    if (c.createdSeconds === 0) c.createdSeconds = (s.createdSeconds ?? 0) > 0 ? (s.createdSeconds as number) : nowSeconds;
    c.nickname = str(nick);
    c.approved = s.approved;
    c.approvedMe = s.approvedMe;
    c.blocked = s.blocked;
    c.priority = toPriority(s.priority, c.priority);
    c.expirationMode = s.expirationMode;
    c.expirationSeconds = s.expirationSeconds;
    if (c.profileUpdatedSeconds === 0 || c.profileUpdatedSeconds < s.profileUpdatedSeconds) {
      c.profileUpdatedSeconds = s.profileUpdatedSeconds;
      if (s.name) nameBytes = utf8Truncate(s.name, 100);
      c.pic = validPic(s.pic) ? s.pic : null;
    }
    writeContact(entry, c, nameBytes);
    all.set(key, entry);
  });
}

export function contactsErase(cfg: UserConfig, id: string): boolean {
  return cfg.update(d => (d.get('c') as BtDict | undefined)?.delete(idKey(id)));
}

// ========================================================================== ConvoInfoVolatile

export type VolatileInfo = { id: string; lastReadMs: number; unread: boolean };

function readVolatile(top: BtValue | undefined, prefix: number): Array<VolatileInfo> {
  if (!(top instanceof Map)) return [];
  const out: Array<VolatileInfo> = [];
  for (const [k, v] of top) {
    if (!(v instanceof Map) || k.length !== 33 || k.charCodeAt(0) !== prefix) continue;
    out.push({ id: idFromKey(k), lastReadMs: int(v, 'r'), unread: int(v, 'u') !== 0 });
  }
  return out;
}

export function volatileGetAll1o1(cfg: UserConfig): Array<VolatileInfo> {
  return readVolatile(cfg.data.get('1'), 0x05);
}

export function volatileGetAllGroups(cfg: UserConfig): Array<VolatileInfo> {
  return readVolatile(cfg.data.get('g'), 0x03);
}

/** ConvoInfoVolatile::set_base */
function writeVolatileBase(e: BtDict, lastRead: number, unread: boolean, nowMs: number) {
  const r = e.get('r');
  if (typeof r === 'number' && lastRead < r) e.set('r', lastRead);
  else if (lastRead > nowMs - PRUNE_LOW) e.set('r', lastRead);
  setFlag(e, 'u', unread);
}

/** set1o1 / setGroup of libsession_util_nodejs: the read position only moves forward */
function volatileSet(cfg: UserConfig, topKey: '1' | 'g', id: string, lastReadMs: number, unread: boolean, nowMs: number): boolean {
  return cfg.update(d => {
    const all = subdict(d, topKey);
    const key = idKey(id);
    const entry = all.get(key) instanceof Map ? (all.get(key) as BtDict) : new Map<string, BtValue>();
    const lastRead = Math.max(int(entry, 'r'), Math.trunc(lastReadMs));
    writeVolatileBase(entry, lastRead, unread, nowMs);
    all.set(key, entry);
  });
}

export function volatileSet1o1(cfg: UserConfig, id: string, lastReadMs: number, unread: boolean, nowMs: number): boolean {
  if (!/^05[0-9a-f]{64}$/.test(id)) throw new Error('Invalid session ID');
  return volatileSet(cfg, '1', id, lastReadMs, unread, nowMs);
}

export function volatileSetGroup(cfg: UserConfig, id: string, lastReadMs: number, unread: boolean, nowMs: number): boolean {
  if (!/^03[0-9a-f]{64}$/.test(id)) throw new Error('Invalid group ID');
  return volatileSet(cfg, 'g', id, lastReadMs, unread, nowMs);
}

export function volatileErase1o1(cfg: UserConfig, id: string): boolean {
  return cfg.update(d => (d.get('1') as BtDict | undefined)?.delete(idKey(id)));
}

export function volatileEraseGroup(cfg: UserConfig, id: string): boolean {
  return cfg.update(d => (d.get('g') as BtDict | undefined)?.delete(idKey(id)));
}

// o -> base URL -> { "#": server pubkey, "R": { lower case room token -> { "r": last read, "u": unread } } }

export type VolatileCommunityInfo = { base: string; room: string; pubkey: string; lastReadMs: number; unread: boolean };

/** ConvoInfoVolatile::begin_communities (comm_iterator_helper): rooms come lower case (no "n" here) */
export function volatileGetAllCommunities(cfg: UserConfig): Array<VolatileCommunityInfo> {
  const out: Array<VolatileCommunityInfo> = [];
  const o = cfg.data.get('o');
  if (!(o instanceof Map)) return out;
  for (const [base, info] of o) {
    if (!(info instanceof Map)) continue;
    const pk = info.get('#');
    const rooms = info.get('R');
    if (!(pk instanceof Uint8Array) || !(rooms instanceof Map)) continue;
    for (const [room, e] of rooms) {
      if (!(e instanceof Map)) continue;
      try {
        if (pk.length !== 32) throw new Error('Invalid pubkey: expected a 32-byte pubkey');
        out.push({ base: canonicalBaseUrl(base), room: canonicalRoom(room), pubkey: toHex(pk), lastReadMs: int(e, 'r'), unread: int(e, 'u') !== 0 });
      } catch {
        continue;
      }
    }
  }
  return out;
}

/** ConvoInfoVolatileWrapper::setCommunityByFullUrl: the read position only moves forward */
export function volatileSetCommunity(cfg: UserConfig, a: { base: string; room: string; pubkey: string }, lastReadMs: number, unread: boolean, nowMs: number): boolean {
  const base = canonicalBaseUrl(a.base);
  const norm = canonicalRoom(a.room);
  if (!/^[0-9a-f]{64}$/.test(a.pubkey)) throw new Error('Invalid pubkey: expected a 32-byte pubkey');
  return cfg.update(d => {
    const server = subdict(subdict(d, 'o'), base);
    const rooms = server.get('R');
    const existing = rooms instanceof Map ? rooms.get(norm) : undefined;
    const entry = existing instanceof Map ? existing : new Map<string, BtValue>();
    const lastRead = Math.max(int(entry, 'r'), Math.trunc(lastReadMs));
    // (libsession writes the server's key even when the room's entry stays empty)
    server.set('#', fromHex(a.pubkey));
    writeVolatileBase(entry, lastRead, unread, nowMs);
    subdict(server, 'R').set(norm, entry);
  });
}

/** ConvoInfoVolatile::erase(community): the server goes too once it has no rooms */
export function volatileEraseCommunity(cfg: UserConfig, a: { base: string; room: string }): boolean {
  const base = canonicalBaseUrl(a.base);
  const norm = canonicalRoom(a.room);
  return cfg.update(d => {
    const o = d.get('o');
    const server = o instanceof Map ? o.get(base) : undefined;
    if (!(server instanceof Map)) return;
    const rooms = server.get('R');
    if (!(rooms instanceof Map) || !rooms.has(norm)) return;
    rooms.delete(norm);
    if (!rooms.size) (o as BtDict).delete(base);
  });
}

/** ConvoInfoVolatile::prune_stale: entries read more than 45 days ago (and not marked unread) */
export function volatilePruneStale(cfg: UserConfig, nowMs: number): boolean {
  const cutoff = nowMs - PRUNE_HIGH;
  const stale = (e: BtDict, pro: boolean) => {
    if (int(e, 'u')) return false;
    if (pro) {
      const tag = bytesOr(e, 'g');
      const expiry = int(e, 'e');
      if (expiry > 0 && tag.length === 32 && expiry * 1000 >= cutoff) return false;
    }
    return int(e, 'r') < cutoff;
  };
  return cfg.update(d => {
    for (const [k, pro] of [
      ['1', true],
      ['C', false],
      ['b', true],
      ['g', false],
    ] as const) {
      const all = d.get(k);
      if (all instanceof Map) for (const [id, e] of [...all]) if (e instanceof Map && stale(e, pro)) all.delete(id);
    }
    const o = d.get('o');
    if (o instanceof Map) {
      for (const [server, info] of [...o]) {
        const rooms = info instanceof Map ? info.get('R') : undefined;
        if (!(rooms instanceof Map)) continue;
        let removed = false;
        for (const [room, e] of [...rooms]) {
          if (e instanceof Map && stale(e, false)) {
            rooms.delete(room);
            removed = true;
          }
        }
        if (removed && !rooms.size) o.delete(server);
      }
    }
  });
}

// ================================================================================= UserGroups

export type GroupEntry = {
  id: string;
  name: string;
  /** admins: the 64 byte group secret key */
  secretKey?: Uint8Array;
  /** members: the 100 byte subaccount authentication data */
  authData?: Uint8Array;
  priority: number;
  joinedSeconds: number;
  notifications: number;
  muteUntilSeconds: number;
  invited: boolean;
  /** 0 not removed, 1 kicked, 2 group destroyed */
  removedStatus: number;
};

/** group_info::load */
function loadGroup(id: string, d: BtDict | undefined): GroupEntry {
  const e = d ?? new Map();
  const notify = int(e, '@');
  const g: GroupEntry = {
    id,
    name: str(bytesOr(e, 'n')),
    priority: int(e, '+'),
    joinedSeconds: toEpochSeconds(Math.max(0, int(e, 'j'))),
    notifications: notify >= 0 && notify <= 3 ? notify : 0,
    muteUntilSeconds: toEpochSeconds(int(e, '!')),
    invited: int(e, 'i') !== 0,
    removedStatus: int(e, 'r'),
  };
  const K = bytesOr(e, 'K');
  if (K.length === 32) {
    const kp = sodium().crypto_sign_seed_keypair(K);
    if (`03${toHex(kp.publicKey)}` === id) g.secretKey = kp.privateKey;
  }
  const s = bytesOr(e, 's');
  if (s.length === 100) g.authData = s;
  return g;
}

/** UserGroups::set(group_info) */
function writeGroup(e: BtDict, g: GroupEntry, nameBytes: Uint8Array) {
  setNonzeroInt(e, '+', g.priority);
  setPositiveInt(e, 'j', g.joinedSeconds);
  setPositiveInt(e, '@', g.notifications);
  setPositiveInt(e, '!', g.muteUntilSeconds);
  setFlag(e, 'i', g.invited);
  setNonemptyStr(e, 'n', nameBytes.subarray(0, 100));
  setPositiveInt(e, 'r', g.removedStatus);
  const sk = g.secretKey;
  if (sk?.length === 64 && toHex(sk.subarray(32)) === g.id.slice(2)) e.set('K', sk.slice(0, 32));
  else {
    e.set('K', new Uint8Array(0));
    if (g.authData?.length === 100) e.set('s', g.authData);
    else e.delete('s');
  }
}

export function userGroupsGet(cfg: UserConfig, id: string): GroupEntry | null {
  const e = (cfg.data.get('g') as BtDict | undefined)?.get(idKey(id));
  return e instanceof Map ? loadGroup(id, e) : null;
}

export function userGroupsGetAll(cfg: UserConfig): Array<GroupEntry> {
  const g = cfg.data.get('g');
  if (!(g instanceof Map)) return [];
  const out: Array<GroupEntry> = [];
  for (const [k, v] of g) if (v instanceof Map && k.length === 33 && k.charCodeAt(0) === 0x03) out.push(loadGroup(idFromKey(k), v));
  return out;
}

/** Legacy groups in the config (not supported here, but kept as they are). */
export function userGroupsOtherCounts(cfg: UserConfig): { legacyGroups: number } {
  const C = cfg.data.get('C');
  return { legacyGroups: C instanceof Map ? C.size : 0 };
}

// -------------------------------------------------------------------- communities ("o" entries)
//
// o -> base URL -> { "#": server pubkey (32 bytes), "R": { lower case room token -> {
//     "n": the token as written, "+": priority, "j": joined at, "@": notifications, "!": mute until, "i": invited } } }

export type CommunityEntry = {
  base: string;
  /** the room token as written */
  room: string;
  pubkey: string;
  priority: number;
  joinedSeconds: number;
  notifications: number;
  muteUntilSeconds: number;
};

/** UserGroups::begin_communities (comm_iterator_helper): entries that cannot be read are skipped */
export function userGroupsCommunities(cfg: UserConfig): Array<CommunityEntry> {
  const out: Array<CommunityEntry> = [];
  const o = cfg.data.get('o');
  if (!(o instanceof Map)) return out;
  for (const [base, info] of o) {
    if (!(info instanceof Map)) continue;
    const pk = info.get('#');
    if (!(pk instanceof Uint8Array)) continue;
    const rooms = info.get('R');
    if (!(rooms instanceof Map)) continue;
    for (const [roomKey, e] of rooms) {
      if (!(e instanceof Map)) continue;
      try {
        const canonicalBase = canonicalBaseUrl(base);
        if (pk.length !== 32) throw new Error('Invalid pubkey: expected a 32-byte pubkey');
        let room = roomKey;
        canonicalRoom(room);
        const n = e.get('n');
        if (n instanceof Uint8Array) {
          room = str(n);
          canonicalRoom(room);
        }
        const notify = int(e, '@');
        out.push({
          base: canonicalBase,
          room,
          pubkey: toHex(pk),
          priority: int(e, '+'),
          joinedSeconds: toEpochSeconds(Math.max(0, int(e, 'j'))),
          notifications: notify >= 0 && notify <= 3 ? notify : 0,
          muteUntilSeconds: toEpochSeconds(int(e, '!')),
        });
      } catch {
        continue;
      }
    }
  }
  return out;
}

/** UserGroupsWrapper::setCommunityByFullUrl: joined (or its priority changed) */
export function userGroupsSetCommunity(cfg: UserConfig, a: { base: string; room: string; pubkey: string }, priority: number): boolean {
  const base = canonicalBaseUrl(a.base);
  const norm = canonicalRoom(a.room);
  if (!/^[0-9a-f]{64}$/.test(a.pubkey)) throw new Error('Invalid pubkey: expected a 32-byte pubkey');
  return cfg.update(d => {
    const server = subdict(subdict(d, 'o'), base);
    server.set('#', fromHex(a.pubkey));
    const e = subdict(subdict(server, 'R'), norm);
    // (get_or_construct_community loads what is there, the room as it was written first included,
    // then set() writes all of it back)
    const n = e.get('n');
    let room = a.room;
    if (n instanceof Uint8Array) {
      try {
        room = canonicalRoom(str(n)) && str(n);
      } catch {
        room = a.room;
      }
    }
    setNonzeroInt(e, '+', toPriority(priority, int(e, '+')));
    setPositiveInt(e, 'j', toEpochSeconds(Math.max(0, int(e, 'j'))));
    const notify = int(e, '@');
    setPositiveInt(e, '@', notify >= 0 && notify <= 3 ? notify : 0);
    setPositiveInt(e, '!', toEpochSeconds(int(e, '!')));
    setFlag(e, 'i', int(e, 'i') !== 0);
    e.set('n', utf8(room));
  });
}

/** UserGroups::erase_community: left; the server goes too once it has no rooms */
export function userGroupsEraseCommunity(cfg: UserConfig, a: { base: string; room: string }): boolean {
  const base = canonicalBaseUrl(a.base);
  const norm = canonicalRoom(a.room);
  return cfg.update(d => {
    const o = d.get('o');
    const server = o instanceof Map ? o.get(base) : undefined;
    if (!(server instanceof Map)) return;
    const rooms = server.get('R');
    if (rooms instanceof Map) rooms.delete(norm);
    if (!(rooms instanceof Map) || !rooms.size) (o as BtDict).delete(base);
  });
}

export type GroupSet = {
  id: string;
  priority?: number;
  joinedSeconds?: number;
  invitePending?: boolean;
  secretKey?: Uint8Array | null;
  authData?: Uint8Array | null;
  name?: string | null;
};

function changeGroup(cfg: UserConfig, id: string, onlyExisting: boolean, fn: (g: GroupEntry) => void): boolean {
  if (!/^03[0-9a-f]{64}$/.test(id)) throw new Error('Invalid group ID');
  return cfg.update(d => {
    const all = subdict(d, 'g');
    const key = idKey(id);
    const existing = all.get(key);
    if (onlyExisting && !(existing instanceof Map)) return;
    const entry = existing instanceof Map ? existing : new Map<string, BtValue>();
    const g = loadGroup(id, entry);
    const nameBefore = bytesOr(entry, 'n');
    const nameStr = g.name;
    fn(g);
    writeGroup(entry, g, g.name === nameStr ? nameBefore : utf8(g.name));
    all.set(key, entry);
  });
}

/** UserGroupsWrapper::setGroup of libsession_util_nodejs: only the given (non-empty) fields change */
export function userGroupsSet(cfg: UserConfig, s: GroupSet): boolean {
  if (s.joinedSeconds !== undefined && s.joinedSeconds > 9_000_000_000) throw new Error('group.joined_at is too far in the future');
  return changeGroup(cfg, s.id, false, g => {
    if (s.priority !== undefined) g.priority = toPriority(s.priority, g.priority);
    if (s.joinedSeconds !== undefined) g.joinedSeconds = s.joinedSeconds;
    if (s.invitePending !== undefined) g.invited = s.invitePending;
    if (s.secretKey?.length) g.secretKey = s.secretKey;
    if (s.authData?.length) g.authData = s.authData;
    if (s.name) g.name = s.name;
  });
}

/** group_info::mark_kicked */
export function userGroupsMarkKicked(cfg: UserConfig, id: string): boolean {
  return changeGroup(cfg, id, true, g => {
    g.secretKey = undefined;
    g.authData = undefined;
    if (g.removedStatus !== 2) g.removedStatus = 1;
  });
}

/** group_info::mark_destroyed */
export function userGroupsMarkDestroyed(cfg: UserConfig, id: string): boolean {
  return changeGroup(cfg, id, true, g => {
    g.secretKey = undefined;
    g.authData = undefined;
    g.removedStatus = 2;
  });
}

/** group_info::mark_invited: invited again after having been removed */
export function userGroupsMarkInvited(cfg: UserConfig, id: string): boolean {
  return changeGroup(cfg, id, true, g => {
    if (g.removedStatus === 1) g.removedStatus = 0;
  });
}

export function userGroupsErase(cfg: UserConfig, id: string): boolean {
  return cfg.update(d => (d.get('g') as BtDict | undefined)?.delete(idKey(id)));
}

/** session-desktop isErasedGroupStub: what a merge can leave behind of a group erased elsewhere */
export function isErasedGroupStub(g: GroupEntry): boolean {
  return (g.removedStatus === 1 || g.removedStatus === 2) && !g.name && !g.secretKey?.length && !g.authData?.length;
}
