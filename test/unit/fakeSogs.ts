// A community server (SOGS) for client tests: rooms, capabilities, /batch, messages (recent, since a
// seqno, with deletions and reaction-only updates), posts, files, reactions and deletions, with the
// X-SOGS-* signatures checked like session-pysogs does (blinded IDs, nonces used once).
import { sodium } from '../../src/core/sodium';
import { concat, fromBase64, fromHex, fromUtf8, randomBytes, toBase64, toHex, utf8 } from '../../src/core/bytes';
import type { ServerDest, V4Request } from '../../src/core/net/onion';
import type { SessionClient } from '../../src/client/client';

export type FakeRoom = {
  token: string;
  name: string;
  description?: string;
  imageId?: number;
  infoUpdates: number;
  read: boolean;
  write: boolean;
  upload: boolean;
  admins: Array<string>;
  moderators: Array<string>;
  activeUsers: number;
};

type Msg = {
  id: number;
  seqno: number;
  /** seqno of the last change of its data (post, deletion) */
  dataSeqno: number;
  session_id: string;
  posted: number;
  data: string | null;
  signature: string | null;
  deleted?: boolean;
  files: Array<number>;
  reactions: Map<string, { index: number; reactors: Array<string> }>;
};

export class FakeSogs {
  readonly keys = sodium().crypto_box_keypair();
  readonly pubkey = toHex(this.keys.publicKey);
  readonly rooms = new Map<string, FakeRoom>();
  readonly msgs = new Map<string, Array<Msg>>();
  readonly files = new Map<number, { room: string; data: Uint8Array }>();
  capabilities = ['blind', 'reactions', 'sogs'];
  requests: Array<{ method: string; path: string; who: string | null }> = [];
  /** users who may not read a room (banned) */
  banned = new Set<string>();
  /** blinded IDs that made a signed request (session-pysogs only delivers to users it has seen) */
  users = new Set<string>();
  /** direct messages between blinded IDs (inboxes and outboxes) */
  dms: Array<{ id: number; posted_at: number; sender: string; recipient: string; data: Uint8Array }> = [];
  private nextDm = 1;
  private seqno = 0;
  private nextId = 1;
  private nextFile = 1;
  private nonces = new Set<string>();
  private reactionIndex = 0;

  constructor(
    readonly host: string,
    readonly protocol: 'http' | 'https' = 'https'
  ) {}

  get base() {
    return `${this.protocol}://${this.host}`;
  }

  url(token: string) {
    return `${this.base}/${token}?public_key=${this.pubkey}`;
  }

  addRoom(r: Partial<FakeRoom> & { token: string }) {
    const room: FakeRoom = { name: r.token, infoUpdates: 1, read: true, write: true, upload: true, admins: [], moderators: [], activeUsers: 1, ...r };
    this.rooms.set(r.token, room);
    this.msgs.set(r.token, []);
    return room;
  }

  addFile(token: string, data: Uint8Array): number {
    const id = this.nextFile++;
    this.files.set(id, { room: token, data });
    return id;
  }

  /** a message posted as someone (as pysogs stores it) */
  addMessage(token: string, sender: string, data: Uint8Array, signature: Uint8Array, files: Array<number> = [], postedSeconds = Date.now() / 1000): Msg {
    const seqno = ++this.seqno;
    const m: Msg = { id: this.nextId++, seqno, dataSeqno: seqno, session_id: sender, posted: postedSeconds, data: toBase64(data), signature: toBase64(signature), files, reactions: new Map() };
    this.msgs.get(token)!.push(m);
    return m;
  }

  deleteMessage(token: string, id: number) {
    const m = this.msgs.get(token)!.find(x => x.id === id)!;
    m.deleted = true;
    m.data = null;
    m.signature = null;
    m.reactions.clear();
    m.seqno = m.dataSeqno = ++this.seqno;
  }

  react(token: string, id: number, who: string, emoji: string, remove = false): boolean {
    const m = this.msgs.get(token)!.find(x => x.id === id && !x.deleted);
    if (!m) return false;
    const e = m.reactions.get(emoji) ?? { index: this.reactionIndex++, reactors: [] };
    const has = e.reactors.includes(who);
    if (remove ? !has : has) return false;
    e.reactors = remove ? e.reactors.filter(x => x !== who) : [...e.reactors, who];
    if (e.reactors.length) m.reactions.set(emoji, e);
    else m.reactions.delete(emoji);
    m.seqno = ++this.seqno;
    return true;
  }

  /** the room's details changed (name, image...) */
  touchRoom(token: string, patch: Partial<FakeRoom>) {
    const r = this.rooms.get(token)!;
    Object.assign(r, patch);
    r.infoUpdates++;
  }

  // ------------------------------------------------------------------------------- the server

  attach(client: SessionClient) {
    const prev = client.net.serverRequest.bind(client.net);
    client.net.serverRequest = (async (dest: ServerDest, req: V4Request, opts?: unknown) => {
      if (dest.host !== this.host) return prev(dest, req, opts as never);
      if (dest.x25519 !== this.pubkey) throw new Error('onion request: the server could not decrypt it');
      return this.handle(req);
    }) as typeof client.net.serverRequest;
  }

  handle(req: V4Request): { code: number; headers: Record<string, string>; body: Uint8Array } {
    const body = req.body === undefined || req.body === null ? new Uint8Array(0) : typeof req.body === 'string' ? utf8(req.body) : req.body;
    const who = this.authenticate(req.method, req.endpoint, req.headers ?? {}, body);
    if (who === 'invalid') return this.reply(401, { error: 'invalid signature' });
    if (who) this.users.add(who);
    this.requests.push({ method: req.method, path: req.endpoint, who });
    if (req.endpoint === '/batch' || req.endpoint === '/sequence') {
      const subs = JSON.parse(fromUtf8(body)) as Array<{ method: string; path: string; json?: unknown; b64?: string }>;
      const out: Array<{ code: number; headers: Record<string, string>; body: unknown }> = [];
      for (const s of subs) {
        const sb = s.json !== undefined ? utf8(JSON.stringify(s.json)) : s.b64 ? fromBase64(s.b64) : new Uint8Array(0);
        const r = this.route(s.method, s.path, who, sb);
        out.push({ code: r.code, headers: { 'content-type': 'application/json' }, body: r.json ?? null });
        if (req.endpoint === '/sequence' && r.code >= 400) break;
      }
      return this.reply(200, out);
    }
    const r = this.route(req.method, req.endpoint, who, body);
    if (r.raw) return { code: r.code, headers: { 'content-type': 'application/octet-stream' }, body: r.raw };
    return this.reply(r.code, r.json ?? {});
  }

  private reply(code: number, json: unknown) {
    return { code, headers: { 'content-type': 'application/json' }, body: utf8(JSON.stringify(json)) };
  }

  /** session-pysogs handle_http_auth: who signed it (null: not signed), or 'invalid' */
  private authenticate(method: string, path: string, h: Record<string, string>, body: Uint8Array): string | null | 'invalid' {
    const pk = h['X-SOGS-Pubkey'];
    if (!pk) return null;
    const ts = h['X-SOGS-Timestamp'];
    const nonce = h['X-SOGS-Nonce'];
    const sig = h['X-SOGS-Signature'];
    if (!/^15[0-9a-f]{64}$/.test(pk) || !ts || !nonce || !sig) return 'invalid';
    if (Math.abs(Number(ts) - Date.now() / 1000) > 24 * 3600) return 'invalid';
    if (this.nonces.has(nonce)) return 'invalid';
    this.nonces.add(nonce);
    const parts = [this.keys.publicKey, fromBase64(nonce), utf8(ts), utf8(method), utf8(path)];
    if (body.length) parts.push(sodium().crypto_generichash(64, body, null));
    try {
      return sodium().crypto_sign_verify_detached(fromBase64(sig), concat(...parts), fromHex(pk.slice(2))) ? pk : 'invalid';
    } catch {
      return 'invalid';
    }
  }

  private roomJson(r: FakeRoom, who: string | null) {
    const mod = !!who && (r.admins.includes(who) || r.moderators.includes(who));
    return {
      token: r.token,
      name: r.name,
      description: r.description ?? '',
      image_id: r.imageId ?? null,
      info_updates: r.infoUpdates,
      active_users: r.activeUsers,
      active_users_cutoff: 604800,
      admins: r.admins,
      moderators: r.moderators,
      read: r.read,
      write: r.write,
      upload: r.upload,
      message_sequence: this.seqno,
      created: 1600000000,
      ...(mod ? { moderator: true, hidden_admins: [], hidden_moderators: [] } : {}),
    };
  }

  private messageJson(m: Msg, who: string | null, reactionsOnly: boolean, reactors: number) {
    const reactions: Record<string, { index: number; count: number; reactors: Array<string>; you?: true }> = {};
    for (const [emoji, e] of m.reactions) {
      reactions[emoji] = { index: e.index, count: e.reactors.length, reactors: e.reactors.slice(0, reactors) };
      if (who && e.reactors.includes(who)) reactions[emoji].you = true;
    }
    if (reactionsOnly) return { id: m.id, seqno: m.seqno, reactions };
    if (m.deleted) return { id: m.id, session_id: m.session_id, posted: m.posted, seqno: m.seqno, deleted: true, data: null, signature: null };
    return { id: m.id, session_id: m.session_id, posted: m.posted, seqno: m.seqno, data: m.data, signature: m.signature, reactions };
  }

  private route(method: string, fullPath: string, who: string | null, body: Uint8Array): { code: number; json?: unknown; raw?: Uint8Array } {
    const [path, query = ''] = fullPath.split('?');
    const q = new URLSearchParams(query);
    const reactors = Number(q.get('reactors') ?? 0);
    let m: RegExpExecArray | null;
    if (method === 'GET' && path === '/capabilities') return { code: 200, json: { capabilities: this.capabilities } };
    if (method === 'GET' && path === '/rooms') return { code: 200, json: [...this.rooms.values()].map(r => this.roomJson(r, who)) };
    // session-pysogs routes/dm.py
    if ((m = /^\/(inbox|outbox)(?:\/since\/(\d+))?$/.exec(path)) && method === 'GET') {
      if (!who) return { code: 401, json: {} };
      const out = m[1] === 'outbox';
      const since = m[2] !== undefined ? Number(m[2]) : null;
      const list = this.dms.filter(x => (out ? x.sender === who : x.recipient === who) && (since === null || x.id > since)).slice(0, Number(q.get('limit') ?? 100));
      if (!list.length && since !== null) return { code: 304 };
      return { code: 200, json: list.map(x => ({ id: x.id, posted_at: x.posted_at, expires_at: x.posted_at + 15 * 86400, sender: x.sender, recipient: x.recipient, message: toBase64(x.data) })) };
    }
    if ((m = /^\/inbox\/(15[0-9a-f]{64})$/.exec(path)) && method === 'POST') {
      if (!who) return { code: 401, json: {} };
      if (!this.users.has(m[1])) return { code: 404, json: {} };
      const j = JSON.parse(fromUtf8(body)) as { message?: string };
      if (!j.message) return { code: 400, json: {} };
      const dm = { id: this.nextDm++, posted_at: Date.now() / 1000, sender: who, recipient: m[1], data: fromBase64(j.message) };
      this.dms.push(dm);
      return { code: 201, json: { id: dm.id, posted_at: dm.posted_at, expires_at: dm.posted_at + 15 * 86400, sender: dm.sender, recipient: dm.recipient } };
    }
    // session-pysogs routes/users.py: moderators, bans (admins only promote)
    if ((m = /^\/user\/((?:05|15)[0-9a-f]{64})\/(moderator|ban|unban)$/.exec(path)) && method === 'POST') {
      if (!who) return { code: 401, json: {} };
      const target = m[1];
      const j = JSON.parse(fromUtf8(body)) as { rooms?: Array<string>; admin?: boolean; moderator?: boolean };
      const rooms = (j.rooms ?? []).map(t => this.rooms.get(t));
      if (!rooms.length || rooms.some(r => !r)) return { code: 404, json: {} };
      for (const r of rooms as Array<FakeRoom>) {
        const admin = r.admins.includes(who);
        const mod = admin || r.moderators.includes(who);
        if (m[2] === 'moderator' ? !admin : !mod) return { code: 403, json: { error: 'not allowed' } };
      }
      for (const r of rooms as Array<FakeRoom>) {
        if (m[2] === 'moderator') {
          r.admins = r.admins.filter(x => x !== target);
          r.moderators = r.moderators.filter(x => x !== target);
          if (j.admin) r.admins.push(target);
          else if (j.moderator) r.moderators.push(target);
          r.infoUpdates++;
        } else if (m[2] === 'ban') this.banned.add(target);
        else this.banned.delete(target);
      }
      return { code: 200, json: {} };
    }
    m = /^\/room\/([\w-]+)(\/.*)?$/.exec(path);
    if (!m) return { code: 404, json: { error: 'not found' } };
    const r = this.rooms.get(m[1]);
    if (!r) return { code: 404, json: { error: 'no such room' } };
    if (who && this.banned.has(who)) return { code: 403, json: { error: 'banned' } };
    const rest = m[2] ?? '';
    const list = this.msgs.get(r.token)!;
    const isMod = !!who && (r.admins.includes(who) || r.moderators.includes(who));
    if (method === 'GET' && rest === '') return { code: 200, json: this.roomJson(r, who) };
    if (method === 'GET' && (m = /^\/pollInfo\/(\d+)$/.exec(rest))) {
      const out: Record<string, unknown> = { token: r.token, active_users: r.activeUsers, read: r.read, write: r.write, upload: r.upload };
      if (Number(m[1]) !== r.infoUpdates) out.details = this.roomJson(r, who);
      return { code: 200, json: out };
    }
    if (method === 'GET' && rest === '/messages/recent') {
      const shown = list.filter(x => !x.deleted).slice(-Math.min(Number(q.get('limit') ?? 100), 256)).reverse();
      return { code: 200, json: shown.map(x => this.messageJson(x, who, false, reactors)) };
    }
    if (method === 'GET' && (m = /^\/messages\/since\/(\d+)$/.exec(rest))) {
      const since = Number(m[1]);
      const withReactions = q.get('t') === 'r';
      const changed = list.filter(x => x.seqno > since && (withReactions || x.dataSeqno > since)).sort((a, b) => a.seqno - b.seqno).slice(0, Number(q.get('limit') ?? 100));
      return { code: 200, json: changed.map(x => this.messageJson(x, who, withReactions && x.dataSeqno <= since, reactors)) };
    }
    if (!who) return { code: 401, json: { error: 'not signed' } };
    if (method === 'POST' && rest === '/message') {
      if (!r.write) return { code: 403, json: { error: 'no write permission' } };
      const j = JSON.parse(fromUtf8(body)) as { data: string; signature: string; files?: Array<number | string> };
      const data = fromBase64(j.data);
      // session-pysogs: signed by the poster's (blinded) key
      if (!sodium().crypto_sign_verify_detached(fromBase64(j.signature), data, fromHex(who.slice(2)))) return { code: 400, json: { error: 'bad signature' } };
      const msg = this.addMessage(r.token, who, data, fromBase64(j.signature), (j.files ?? []).map(Number));
      return { code: 201, json: this.messageJson(msg, who, false, 0) };
    }
    if (method === 'POST' && rest === '/file') {
      if (!r.upload) return { code: 403, json: { error: 'no upload permission' } };
      return { code: 201, json: { id: this.addFile(r.token, body.slice()) } };
    }
    if (method === 'GET' && (m = /^\/file\/(\d+)$/.exec(rest))) {
      const f = this.files.get(Number(m[1]));
      if (!f || f.room !== r.token) return { code: 404, json: { error: 'no such file' } };
      return { code: 200, raw: f.data };
    }
    if ((method === 'PUT' || method === 'DELETE') && (m = /^\/reaction\/(\d+)\/(.+)$/.exec(rest))) {
      if (!this.capabilities.includes('reactions')) return { code: 404, json: {} };
      const done = this.react(r.token, Number(m[1]), who, m[2], method === 'DELETE');
      return { code: 200, json: method === 'PUT' ? { added: done, seqno: this.seqno } : { removed: done, seqno: this.seqno } };
    }
    if (method === 'PUT' && rest === '') {
      if (!r.admins.includes(who)) return { code: 403, json: {} };
      const j = JSON.parse(fromUtf8(body)) as { name?: string; description?: string; image?: number };
      if (j.image !== undefined && this.files.get(j.image)?.room !== r.token) return { code: 406, json: {} };
      this.touchRoom(r.token, { ...(j.name !== undefined ? { name: j.name } : {}), ...(j.description !== undefined ? { description: j.description } : {}), ...(j.image !== undefined ? { imageId: j.image } : {}) });
      return { code: 200, json: {} };
    }
    if (method === 'DELETE' && (m = /^\/reactions\/(\d+)\/(.+)$/.exec(rest))) {
      if (!isMod) return { code: 403, json: {} };
      const msg = list.find(x => x.id === Number(m![1]));
      if (!msg) return { code: 404, json: {} };
      msg.reactions.delete(m[2]);
      msg.seqno = ++this.seqno;
      return { code: 200, json: { removed: 1, seqno: this.seqno } };
    }
    if (method === 'DELETE' && (m = /^\/all\/((?:05|15)[0-9a-f]{64})$/.exec(rest))) {
      if (!isMod) return { code: 403, json: {} };
      for (const x of list) if (x.session_id === m[1] && !x.deleted) this.deleteMessage(r.token, x.id);
      return { code: 200, json: {} };
    }
    if (method === 'DELETE' && (m = /^\/message\/(\d+)$/.exec(rest))) {
      const msg = list.find(x => x.id === Number(m![1]) && !x.deleted);
      if (!msg) return { code: 404, json: {} };
      if (msg.session_id !== who && !isMod) return { code: 403, json: { error: 'not yours' } };
      this.deleteMessage(r.token, msg.id);
      return { code: 200, json: {} };
    }
    return { code: 404, json: { error: 'not found' } };
  }
}

/** A post of someone to a room, the way Session's clients make one. */
export function randomFileBytes(n: number) {
  return randomBytes(n);
}
