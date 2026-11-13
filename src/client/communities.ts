// Communities (Session Open Group Servers, SOGS v3), like session-desktop's open_group_api:
// joining (JoinOpenGroupV2, OpenGroupManagerV2.attemptConnectionV2), one poller per server
// (OpenGroupServerPoller: one /batch of capabilities, room info and new messages for all its
// rooms), what the polls bring (sogsApiV3 handleBatchPollResults: messages, deletions, reactions,
// room details), posting (sogsV3SendMessage; files go to the room: sogsV3SendFile), reactions
// (sogsV3SendReaction), deletions (sogsV3DeleteMessages) and room images (sogsV3RoomImage).
//
// On a community server we appear as our blinded ID (core/blinding.ts), not our Account ID; every
// request is signed with it. Joined communities are kept in the UserGroups config, so they appear
// on our other devices (and theirs here); how far they were read is kept in ConvoInfoVolatile.
import { fromBase64, fromHex, randomBytes, toHex } from '../core/bytes';
import { blind15Id, blind15IdsOf } from '../core/blinding';
import type { CommunityEntry } from '../core/userConfigs';
import { SessionProtos, num } from '../core/proto';
import {
  SESSION_SOGS,
  canonicalRoom,
  communityId,
  communityUrl,
  decodeCommunityInbox,
  decodeCommunityMessage,
  encodeCommunityInbox,
  encodeCommunityMessage,
  isBlindedId,
  parseCommunityUrl,
  sameServer,
  signedPost,
  verifyCommunityMessage,
  type CommunityAddress,
} from '../core/sogs';
import { sogsBatch, sogsJson, sogsRequest, type SogsServer, type SubRequest, type SubResponse } from '../core/net/sogsApi';
import { blind15Sign } from '../core/blinding';
import { toBase64, utf8 } from '../core/bytes';
import * as M from './messages';
import type { SessionClient } from './client';
import type { Attachment, Avatar, Message } from './types';

export type RoomState = {
  /** the conversation: base URL and room token */
  id: string;
  base: string;
  /** the room token, as the server has it */
  room: string;
  /** the server's X25519 public key, hex */
  pubkey: string;
  name: string;
  description?: string;
  imageId?: number;
  /** which room image is stored as the conversation's picture */
  imageStored?: number;
  /** the server's counter of changes to the room details */
  infoUpdates: number;
  /** the newest message (or change of one) fetched */
  seqno: number;
  activeUsers?: number;
  admins: Array<string>;
  moderators: Array<string>;
  read: boolean;
  write: boolean;
  upload: boolean;
  joinedAt: number;
};

/** What the messages of a community member said about them (session-desktop: the profile of their blinded conversation). */
export type CommunityProfile = {
  name?: string;
  avatar?: Avatar;
  /** ms: when their profile was last changed (or the time of the message that brought it) */
  at: number;
  /** the server public key their blinded ID belongs to */
  server: string;
  /** their newest post says they take no message requests (session-desktop blocksSogsMsgReqsTimestamp) */
  blocksRequests?: boolean;
  /** (the time of that post) */
  blocksAt?: number;
};

export type CommunitiesState = {
  rooms: Array<RoomState>;
  caps: Record<string, Array<string>>;
  /** per server: the newest message of our inbox and outbox fetched (session-desktop lastInboxIdFetched) */
  boxes?: Record<string, { inbox: number; outbox: number }>;
  /** blinded IDs whose Account ID we learnt (session-desktop knownBlindedkeys): blinded ID, Account ID, server key */
  known?: Array<[string, string, string]>;
};
/** (kept in a record of their own: they change less often than the rooms) */
export type CommunityProfiles = Array<[string, CommunityProfile]>;

/** a room of Session's server, offered when joining (session-desktop loadDefaultRooms) */
export type DefaultRoom = { token: string; name: string; description?: string; activeUsers?: number; imageId?: number; url: string };

export type CommunityErrorKind = 'invalid' | 'joined' | 'failed';

/** Messages are those of session-desktop (communityEnterUrlErrorInvalid, communityJoinedAlready, communityJoinError); `detail` says why. */
export class CommunityError extends Error {
  constructor(
    readonly kind: CommunityErrorKind,
    message: string,
    readonly detail?: string
  ) {
    super(message);
  }
}

/** the file is no longer on the community server */
export class CommunityFileGoneError extends Error {
  constructor() {
    super('This file no longer exists on the community server');
  }
}

/** session-desktop Reactions.SOGSReactorsFetchCount */
export const REACTORS = 5;
/** what is kept of a community here: its newest messages */
const MAX_MESSAGES = 500;
const MAX_PROFILES = 3000;
/** session-desktop pollForEverythingInterval (10 s); less often in the background */
const POLL_ACTIVE_MS = 10_000;
const POLL_BACKGROUND_MS = 30_000;
/** session-desktop shouldProcessContentMessage: a community message's own time may differ from the server's by this */
const CLOCK_WINDOW_MS = 6 * 3600_000;
/** what one /messages request brings at most (SOGS default) */
const PAGE = 100;
/** session-desktop MAX_SUBREQUESTS_COUNT: people promoted at once */
const MAX_SUBREQUESTS = 20;

type SogsMessage = {
  id: number;
  session_id?: string;
  posted?: number;
  edited?: number;
  seqno: number;
  data?: string | null;
  signature?: string | null;
  deleted?: boolean;
  reactions?: Record<string, { index?: number; count?: number; reactors?: Array<string>; you?: boolean }>;
};

/** a message of our inbox or outbox (session-pysogs routes/dm.py) */
type BoxMessage = { id: number; posted_at?: number; sender?: string; recipient?: string; message?: string };

type RoomDetails = {
  token?: string;
  name?: string;
  description?: string;
  image_id?: number | null;
  info_updates?: number;
  active_users?: number;
  admins?: Array<string>;
  moderators?: Array<string>;
  hidden_admins?: Array<string>;
  hidden_moderators?: Array<string>;
  read?: boolean;
  write?: boolean;
  upload?: boolean;
  /** the room's newest change */
  message_sequence?: number;
};

/** Session's own server is always written as https://open.getsession.org (session-desktop prefers https for it) */
function normBase(base: string): string {
  return sameServer(base, SESSION_SOGS.base) ? SESSION_SOGS.base : base;
}

function uuid() {
  const h = toHex(randomBytes(16));
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20)}`;
}

export class CommunityManager {
  private rooms = new Map<string, RoomState>();
  private caps = new Map<string, Array<string>>();
  private boxes = new Map<string, { inbox: number; outbox: number }>();
  private known = new Map<string, { sessionId: string; server: string }>();
  private profiles = new Map<string, CommunityProfile>();
  /** our blinded ID per server public key */
  private ourIds = new Map<string, string>();
  private pollers = new Map<string, { timer: ReturnType<typeof setTimeout> | null; wake: (() => void) | null; failures: number }>();
  private joining = new Map<string, Promise<string>>();
  /** the communities of the UserGroups config, and when joining the ones not joined here may be tried again */
  private wanted: Array<CommunityEntry> = [];
  private joinFailures = new Map<string, { count: number; next: number }>();
  private retryTimer: ReturnType<typeof setInterval> | null = null;
  private images = new Map<string, Promise<void>>();
  private imageFailures = new Map<string, { count: number; next: number }>();
  private avatarQueue: Array<string> = [];
  private avatarsActive = 0;
  private started = false;
  /** (tests drive the polls themselves) */
  autoPoll = true;

  constructor(private readonly client: SessionClient) {}

  // ---------------------------------------------------------------------------------- state

  load(s: CommunitiesState | undefined, profiles: CommunityProfiles | undefined) {
    for (const r of s?.rooms ?? []) this.rooms.set(r.id, { ...r });
    for (const [base, c] of Object.entries(s?.caps ?? {})) this.caps.set(base, c);
    for (const [base, b] of Object.entries(s?.boxes ?? {})) this.boxes.set(base, { ...b });
    for (const [blinded, sessionId, server] of s?.known ?? []) this.known.set(blinded, { sessionId, server });
    for (const [id, p] of profiles ?? []) this.profiles.set(id, p);
  }

  export(): CommunitiesState {
    return {
      rooms: [...this.rooms.values()],
      caps: Object.fromEntries(this.caps),
      boxes: Object.fromEntries(this.boxes),
      known: [...this.known].map(([b, k]) => [b, k.sessionId, k.server]),
    };
  }

  exportProfiles(): CommunityProfiles {
    return [...this.profiles];
  }

  /** the vault records of community members' pictures */
  recordKeys(): Array<string> {
    return [...this.profiles].filter(([, p]) => p.avatar).map(([id]) => `avatar:${id}`);
  }

  private dirty() {
    this.client.markDirty('communities');
  }

  /** @internal the members' profiles changed (their pictures too) */
  profilesChanged() {
    this.client.markDirty('community-profiles');
  }

  get(id: string): RoomState | undefined {
    return this.rooms.get(id);
  }

  all(): Array<RoomState> {
    return [...this.rooms.values()];
  }

  /** the same room: the same server (http or https for Session's), the token in any case */
  sameRoom(a: { base: string; room: string }, b: { base: string; room: string }): boolean {
    return sameServer(normBase(a.base), normBase(b.base)) && a.room.toLowerCase() === b.room.toLowerCase();
  }

  /** a joined room */
  find(base: string, room: string): RoomState | undefined {
    for (const r of this.rooms.values()) if (this.sameRoom(r, { base, room })) return r;
    return undefined;
  }

  /** our blinded ID on the server of a room */
  ourId(room: Pick<RoomState, 'pubkey'>): string {
    let id = this.ourIds.get(room.pubkey);
    if (!id) {
      id = blind15Id(this.client.id.edSk, fromHex(room.pubkey));
      this.ourIds.set(room.pubkey, id);
    }
    return id;
  }

  isUs(id: string): boolean {
    for (const r of this.rooms.values()) if (this.ourId(r) === id) return true;
    return false;
  }

  profileOf(blindedId: string): CommunityProfile | undefined {
    return this.profiles.get(blindedId);
  }

  role(roomId: string, who: string): 'admin' | 'moderator' | null {
    const r = this.rooms.get(roomId);
    if (!r) return null;
    if (r.admins.includes(who)) return 'admin';
    if (r.moderators.includes(who)) return 'moderator';
    return null;
  }

  /** we may delete anyone's messages (session-desktop getIsModerator: admins and moderators) */
  isModerator(roomId: string): boolean {
    const r = this.rooms.get(roomId);
    return !!r && this.role(roomId, this.ourId(r)) !== null;
  }

  /** session-desktop hasReactions: a server with the "reactions" capability */
  canReact(roomId: string): boolean {
    const r = this.rooms.get(roomId);
    return !!r && r.read && (this.caps.get(r.base) ?? []).includes('reactions');
  }

  url(roomId: string): string | null {
    const r = this.rooms.get(roomId);
    return r ? communityUrl(r) : null;
  }

  private server(r: Pick<RoomState, 'base' | 'pubkey'>): SogsServer {
    return { base: r.base, pubkey: r.pubkey };
  }

  // ------------------------------------------------------------------------------ joining

  /**
   * Joins a community from its URL (https://host/room?public_key=…). `silent`: it comes from the
   * UserGroups config (another device joined it), so it is not written there. Resolves with its
   * conversation ID.
   */
  join(input: string, opts: { silent?: boolean; priority?: number } = {}): Promise<string> {
    let a: CommunityAddress;
    try {
      a = parseCommunityUrl(input);
    } catch (e) {
      return Promise.reject(new CommunityError('invalid', 'Invalid URL', (e as Error).message));
    }
    const base = normBase(a.base);
    if (this.find(base, a.room)) return Promise.reject(new CommunityError('joined', 'You are already a member of this community.'));
    const other = [...this.rooms.values()].find(r => r.base === base && r.pubkey !== a.pubkey);
    if (other) return Promise.reject(new CommunityError('failed', 'Failed to join community', 'The public key in this link is not the one of that server.'));
    const key = `${base}/${a.room.toLowerCase()}`;
    const running = this.joining.get(key);
    if (running) return running;
    const p = this.joinRoom(base, a.room, a.pubkey, opts).finally(() => this.joining.delete(key));
    this.joining.set(key, p);
    return p;
  }

  private async joinRoom(base: string, room: string, pubkey: string, opts: { silent?: boolean; priority?: number }): Promise<string> {
    const fail = (detail: string) => new CommunityError('failed', 'Failed to join community', detail);
    let res: Array<SubResponse>;
    try {
      res = await sogsBatch(this.client.net, this.client.id, { base, pubkey }, [
        { method: 'GET', path: '/capabilities' },
        { method: 'GET', path: `/room/${room}` },
        { method: 'GET', path: `/room/${room}/messages/recent?reactors=${REACTORS}` },
      ]);
    } catch (e) {
      throw fail((e as Error).message);
    }
    const caps = (res[0]?.body as { capabilities?: Array<string> } | undefined)?.capabilities;
    if (res[0]?.code !== 200 || !Array.isArray(caps)) throw fail('The server does not answer like a community server.');
    // (servers without blinded IDs run software older than the official clients support)
    if (!caps.includes('blind')) throw fail('The server hosting this community runs software too old for Session.');
    if (res[1]?.code === 404) throw fail('This community does not exist on that server.');
    if (res[1]?.code === 403) throw fail('This community does not let you in (you may be banned from it).');
    if (res[1]?.code !== 200 || !res[1].body) throw fail(`The server answered ${res[1]?.code ?? 'nothing'}.`);
    const info = res[1].body as RoomDetails;
    let token = room;
    try {
      if (typeof info.token === 'string' && info.token) token = info.token;
      canonicalRoom(token);
    } catch {
      token = room;
    }
    if (this.find(base, token)) throw new CommunityError('joined', 'You are already a member of this community.');
    const id = communityId(base, token);
    const r: RoomState = {
      id,
      base,
      room: token,
      pubkey,
      name: token,
      infoUpdates: 0,
      seqno: 0,
      admins: [],
      moderators: [],
      read: true,
      write: false,
      upload: false,
      joinedAt: Date.now(),
    };
    this.caps.set(base, caps);
    this.applyDetails(r, info);
    this.rooms.set(id, r);
    const c = this.client.getOrCreateConvo(id);
    c.type = 'community';
    c.name = r.name;
    c.approved = true;
    c.approvedMe = true;
    c.active = true;
    c.hidden = false;
    c.lastActivity = Math.max(c.lastActivity, Date.now());
    if (opts.priority !== undefined) c.priority = opts.priority;
    // what was said before joining is not unread; joined on another device: as far as it was read there
    const readThere = opts.silent ? this.client.communityReadPosition(r) : 0;
    c.lastReadTs = Math.max(c.lastReadTs, readThere || Date.now());
    this.client.touchConvo(c);
    if (res[2]?.code === 200 && Array.isArray(res[2].body)) this.handleMessages(r, res[2].body as Array<SogsMessage>, true);
    // (a room without messages: the next polls ask for what comes after its newest change)
    if (!r.seqno && typeof info.message_sequence === 'number' && info.message_sequence > 0) r.seqno = info.message_sequence;
    this.dirty();
    if (!opts.silent) this.client.configCommunities(cfg => cfg.set(r, c.priority));
    this.maybeFetchImage(r);
    if (this.started) this.startPoller(base);
    this.client.log('info', `joined community ${id}`);
    this.client.emit();
    return id;
  }

  /**
   * Leaves a community: its messages and details go, and it is removed from the UserGroups and
   * ConvoInfoVolatile configs (when it was left on another device, from what that one left there).
   */
  async leave(roomId: string) {
    const r = this.rooms.get(roomId);
    if (!r) return;
    this.rooms.delete(roomId);
    this.imageFailures.delete(roomId);
    this.dirty();
    this.client.configCommunities(cfg => cfg.erase(r));
    this.client.forgetConversation(roomId);
    if (![...this.rooms.values()].some(x => x.base === r.base)) {
      this.stopPoller(r.base);
      this.caps.delete(r.base);
      // the blinded IDs of that server's members mean nothing elsewhere
      if (![...this.rooms.values()].some(x => x.pubkey === r.pubkey)) this.forgetProfiles(r.pubkey);
    }
    this.client.log('info', `left community ${roomId}`);
    this.client.emit();
  }

  private forgetProfiles(serverPubkey: string) {
    for (const [id, p] of [...this.profiles]) {
      if (p.server !== serverPubkey) continue;
      this.profiles.delete(id);
      if (p.avatar) void this.client.vault.delete(`avatar:${id}`).catch(() => undefined);
    }
    this.avatarQueue = this.avatarQueue.filter(id => this.profiles.has(id));
    this.profilesChanged();
  }

  /**
   * The communities of the UserGroups config (session-desktop handleCommunitiesUpdate: the config
   * is the source of truth): those joined elsewhere are joined here, their priority (pinned) is
   * applied; once the configs are synced, those left elsewhere are left here.
   */
  applyUserGroups(entries: Array<CommunityEntry>, synced: boolean) {
    this.wanted = entries;
    for (const e of entries) {
      const r = this.find(e.base, e.room);
      if (!r) {
        this.tryJoin(e);
        continue;
      }
      const c = this.client.convos.get(r.id);
      if (c && c.priority !== e.priority) {
        c.priority = e.priority;
        this.client.touchConvo(c);
        this.client.emit();
      }
    }
    if (!synced) return;
    for (const r of [...this.rooms.values()]) if (!entries.some(e => this.sameRoom(e, r))) void this.leave(r.id);
  }

  /** a community of the config that is not joined here (yet): tried now, then less and less often */
  private tryJoin(e: CommunityEntry) {
    if (!this.started) return;
    const base = normBase(e.base);
    const key = `${base}/${e.room.toLowerCase()}`;
    const f = this.joinFailures.get(key);
    if (this.joining.has(key) || (f && f.next > Date.now())) return;
    void this.join(communityUrl({ base, room: e.room, pubkey: e.pubkey }), { silent: true, priority: e.priority })
      .then(() => this.joinFailures.delete(key))
      .catch(err => {
        if (err instanceof CommunityError && err.kind === 'joined') return;
        const n = (f?.count ?? 0) + 1;
        this.joinFailures.set(key, { count: n, next: Date.now() + Math.min(3600_000, 60_000 * 2 ** (n - 1)) });
        this.client.log('warn', `could not join ${key}: ${(err as CommunityError).detail ?? (err as Error).message}`);
      });
  }

  // ------------------------------------------------------------------------------ polling

  start() {
    if (this.started) return;
    this.started = true;
    for (const base of new Set([...this.rooms.values()].map(r => r.base))) this.startPoller(base);
    this.retryTimer = setInterval(() => {
      for (const e of this.wanted) if (!this.find(e.base, e.room)) this.tryJoin(e);
    }, 60_000);
    // (failed ones were tried again already; they come back with a new picture)
    for (const [id, p] of this.profiles) if (p.avatar?.state === 'pending') this.queueAvatar(id);
    for (const r of this.rooms.values()) this.maybeFetchImage(r);
  }

  stop() {
    this.started = false;
    for (const base of [...this.pollers.keys()]) this.stopPoller(base);
    if (this.retryTimer) clearInterval(this.retryTimer);
    this.retryTimer = null;
  }

  pollNow() {
    for (const p of this.pollers.values()) {
      if (p.timer) clearTimeout(p.timer);
      p.wake?.();
    }
  }

  private startPoller(base: string) {
    if (this.pollers.has(base) || !this.autoPoll) return;
    const p = { timer: null as ReturnType<typeof setTimeout> | null, wake: null as (() => void) | null, failures: 0 };
    this.pollers.set(base, p);
    void (async () => {
      while (this.pollers.get(base) === p) {
        let more = false;
        try {
          more = await this.pollServer(base);
          p.failures = 0;
        } catch (e) {
          p.failures++;
          this.client.log('warn', `community poll ${base}: ${(e as Error).message}`);
        }
        if (this.pollers.get(base) !== p) break;
        const delay = more ? 300 : p.failures ? Math.min(120_000, 5000 * 2 ** Math.min(5, p.failures - 1)) : this.client.isVisible() ? POLL_ACTIVE_MS : POLL_BACKGROUND_MS;
        await new Promise<void>(resolve => {
          p.timer = setTimeout(resolve, delay);
          p.wake = resolve;
        });
      }
    })();
  }

  private stopPoller(base: string) {
    const p = this.pollers.get(base);
    if (!p) return;
    this.pollers.delete(base);
    if (p.timer) clearTimeout(p.timer);
    p.wake?.();
  }

  /** One poll of a server, for all its rooms (session-desktop makeSubrequestInfo); true if there is more to fetch. */
  async pollServer(base: string): Promise<boolean> {
    const rooms = [...this.rooms.values()].filter(r => r.base === base);
    if (!rooms.length) return false;
    const reqs: Array<SubRequest> = [{ method: 'GET', path: '/capabilities' }];
    for (const r of rooms) {
      reqs.push({ method: 'GET', path: `/room/${r.room}/pollInfo/${r.infoUpdates}` });
      reqs.push({
        method: 'GET',
        path: r.seqno > 0 ? `/room/${r.room}/messages/since/${r.seqno}?t=r&reactors=${REACTORS}` : `/room/${r.room}/messages/recent?reactors=${REACTORS}`,
      });
    }
    // our inbox (when we take message requests from community members) and outbox, on servers with
    // blinded IDs (session-desktop makeSubrequestInfo)
    const box = this.boxes.get(base) ?? { inbox: 0, outbox: 0 };
    const blind = (this.caps.get(base) ?? []).includes('blind');
    const inboxAt = blind && this.client.settings.communityMessageRequests ? reqs.push({ method: 'GET', path: box.inbox ? `/inbox/since/${box.inbox}` : '/inbox' }) - 1 : -1;
    const outboxAt = blind ? reqs.push({ method: 'GET', path: box.outbox ? `/outbox/since/${box.outbox}` : '/outbox' }) - 1 : -1;
    const res = await sogsBatch(this.client.net, this.client.id, this.server(rooms[0]), reqs);
    const caps = (res[0]?.body as { capabilities?: Array<string> } | undefined)?.capabilities;
    if (res[0]?.code === 200 && Array.isArray(caps) && JSON.stringify(caps) !== JSON.stringify(this.caps.get(base))) {
      this.caps.set(base, caps);
      this.dirty();
    }
    let more = false;
    let changed = false;
    rooms.forEach((r, i) => {
      if (this.rooms.get(r.id) !== r) return;
      const info = res[1 + i * 2];
      const msgs = res[2 + i * 2];
      if (info?.code === 200 && info.body && typeof info.body === 'object') {
        const b = info.body as RoomDetails & { details?: RoomDetails };
        // (the room's details only come when they changed; its permissions and active users always)
        if (b.details) changed = this.applyDetails(r, b.details) || changed;
        changed = this.applyDetails(r, { read: b.read, write: b.write, upload: b.upload, active_users: b.active_users }) || changed;
      }
      if (msgs?.code === 200 && Array.isArray(msgs.body)) {
        const list = msgs.body as Array<SogsMessage>;
        changed = this.handleMessages(r, list, false) || changed;
        if (list.length >= PAGE) more = true;
      } else if (msgs && msgs.code !== 200) this.client.log('info', `community ${r.id}: messages ${msgs.code}`);
      this.maybeFetchImage(r);
    });
    for (const [at, out] of [
      [inboxAt, false],
      [outboxAt, true],
    ] as const) {
      const sub = at >= 0 ? res[at] : undefined;
      if (sub?.code === 200 && Array.isArray(sub.body) && sub.body.length) {
        const list = sub.body as Array<BoxMessage>;
        changed = (await this.handleBox(rooms[0], list, out)) || changed;
        if (list.length >= PAGE) more = true;
      }
    }
    if (changed) this.client.emit();
    return more;
  }

  /** true if anything changed */
  private applyDetails(r: RoomState, d: RoomDetails): boolean {
    let changed = false;
    const set = <K extends keyof RoomState>(k: K, v: RoomState[K] | undefined) => {
      if (v === undefined || JSON.stringify(r[k]) === JSON.stringify(v)) return;
      r[k] = v;
      changed = true;
    };
    if (typeof d.name === 'string' && d.name) set('name', d.name.slice(0, 200));
    if (typeof d.description === 'string') {
      if (d.description) set('description', d.description);
      else if (r.description !== undefined) {
        r.description = undefined;
        changed = true;
      }
    }
    if (d.image_id === null && r.imageId !== undefined) {
      r.imageId = undefined;
      changed = true;
    } else if (typeof d.image_id === 'number' && d.image_id !== r.imageId) {
      set('imageId', d.image_id);
      this.imageFailures.delete(r.id);
    }
    if (typeof d.info_updates === 'number') set('infoUpdates', d.info_updates);
    if (typeof d.active_users === 'number') set('activeUsers', d.active_users);
    const ids = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : []);
    if (Array.isArray(d.admins)) set('admins', [...ids(d.admins), ...ids(d.hidden_admins)]);
    if (Array.isArray(d.moderators)) set('moderators', [...ids(d.moderators), ...ids(d.hidden_moderators)]);
    if (typeof d.read === 'boolean') set('read', d.read);
    if (typeof d.write === 'boolean') set('write', d.write);
    if (typeof d.upload === 'boolean') set('upload', d.upload);
    if (!changed) return false;
    this.dirty();
    const c = this.client.convos.get(r.id);
    if (c && c.name !== r.name) {
      c.name = r.name;
      this.client.markDirty('convos');
    }
    if (this.rooms.get(r.id) === r) this.maybeFetchImage(r);
    return true;
  }

  // ----------------------------------------------------------------------------- messages

  /** New messages, deletions and reactions of a room (session-desktop handleMessagesResponseV4); true if any is shown. */
  private handleMessages(r: RoomState, list: Array<SogsMessage>, initial: boolean): boolean {
    const valid = list.filter(m => m && typeof m.id === 'number' && typeof m.seqno === 'number');
    if (!valid.length) return false;
    // (as far as it was fetched, also when nothing of it is shown)
    r.seqno = Math.max(r.seqno, ...valid.map(m => m.seqno));
    this.dirty();
    const sorted = [...valid].sort((a, b) => a.seqno - b.seqno);
    const msgs = this.client.getMessages(r.id);
    const byServerId = new Map<number, Message>();
    for (const m of msgs) if (m.serverId !== undefined) byServerId.set(m.serverId, m);
    const me = this.ourId(r);
    let touched = false;
    for (const sm of sorted) {
      const existing = byServerId.get(sm.id);
      if (sm.deleted) {
        if (existing) {
          this.client.dropMessage(existing);
          byServerId.delete(sm.id);
          touched = true;
        }
        continue;
      }
      if (existing) {
        // (a message is taken once: edits are not shown, like session-desktop filterDuplicatesFromDbAndIncomingV4;
        // nor reactions to one deleted on this device)
        if (sm.reactions && !existing.deleted) {
          this.applyReactions(existing, sm.reactions, me);
          touched = true;
        }
        continue;
      }
      if (!sm.data) continue;
      const msg = this.toMessage(r, sm, me);
      if (!msg) continue;
      const claimedAt = msg.claimedAt;
      delete msg.claimedAt;
      // ours, sent from here, whose answer did not arrive (yet)
      const unsent = msg.outgoing ? msgs.find(x => x.outgoing && x.serverId === undefined && x.sentAt === claimedAt) : undefined;
      if (unsent) {
        unsent.serverId = msg.serverId;
        unsent.status = 'sent';
        unsent.error = undefined;
        if (msg.reactions) {
          unsent.reactions = msg.reactions;
          unsent.reactionCounts = msg.reactionCounts;
        }
        this.client.moveMessage(unsent, msg.sentAt);
        byServerId.set(sm.id, unsent);
        touched = true;
        continue;
      }
      this.client.receiveCommunityMessage(r.id, msg, initial);
      byServerId.set(sm.id, msg);
      touched = true;
    }
    if (touched) {
      this.trim(r.id);
      this.client.touchMessages(r.id);
    }
    return touched;
  }

  /** what is kept of a room: its newest messages */
  private trim(roomId: string) {
    const msgs = this.client.getMessages(roomId);
    if (msgs.length > MAX_MESSAGES) for (const m of msgs.slice(0, msgs.length - MAX_MESSAGES)) this.client.dropMessage(m);
  }

  private toMessage(r: RoomState, sm: SogsMessage, me: string): (Message & { claimedAt?: number }) | null {
    const sender = sm.session_id ?? '';
    const posted = Math.floor((sm.posted ?? 0) * 1000);
    if (!posted || !sender) return null;
    let data: Uint8Array;
    try {
      data = fromBase64(sm.data!);
      // (session-desktop filterOutMessagesInvalidSignature: only messages signed by their sender)
      if (!sm.signature || !verifyCommunityMessage(sender, data, fromBase64(sm.signature))) return null;
    } catch {
      return null;
    }
    let content: SessionProtos.Content;
    try {
      content = decodeCommunityMessage(data).content;
    } catch {
      return null;
    }
    const sig = num(content.sigTimestamp ?? 0);
    if (sig && Math.abs(posted - sig) > CLOCK_WINDOW_MS) return null;
    const dm = content.dataMessage;
    if (!dm) return null;
    const attachments: Array<Attachment> = (dm.attachments ?? []).slice(0, 32).flatMap(p => {
      if (!p.url || !/^https?:\/\//i.test(p.url)) return [];
      return [
        {
          id: uuid(),
          contentType: (p.contentType || 'application/octet-stream').toLowerCase(),
          fileName: p.fileName || undefined,
          size: p.size ?? 0,
          width: p.width || undefined,
          height: p.height || undefined,
          flags: p.flags || undefined,
          caption: p.caption || undefined,
          url: p.url,
          state: 'pending' as const,
        },
      ];
    });
    const body = dm.body || undefined;
    const invite = dm.openGroupInvitation?.url ? dm.openGroupInvitation : null;
    // (session-desktop messageHasVisibleContent)
    if (!body && !attachments.length && !invite && !dm.quote) return null;
    if (sender !== me) this.rememberProfile(r, sender, dm, posted);
    const msg: Message & { claimedAt?: number } = {
      id: uuid(),
      convoId: r.id,
      author: sender,
      outgoing: sender === me,
      // like session-desktop: the server's time (quotes refer to it)
      sentAt: posted,
      receivedAt: Date.now(),
      kind: invite && !body && !attachments.length ? 'community-invite' : 'visible',
      body,
      attachments,
      serverId: sm.id,
      claimedAt: sig,
    };
    if (msg.outgoing) msg.status = 'sent';
    if (dm.quote?.id && dm.quote.author) msg.quote = { id: num(dm.quote.id), author: dm.quote.author };
    if (invite) msg.invite = { name: invite.name || 'Community', url: invite.url };
    if (sm.reactions) this.applyReactions(msg, sm.reactions, me);
    return msg;
  }

  /** session-desktop updateProfileOfContact for the sender's blinded conversation: the newest profile wins */
  private rememberProfile(r: RoomState, sender: string, dm: SessionProtos.IDataMessage, posted: number) {
    // (whether they take message requests: what their newest post says)
    const cur0 = this.profiles.get(sender);
    if (!cur0?.blocksAt || posted >= cur0.blocksAt) {
      const blocks = !!dm.blocksCommunityMessageRequests;
      if (!cur0) this.profiles.set(sender, { at: 0, server: r.pubkey, blocksRequests: blocks, blocksAt: posted });
      else if (cur0.blocksRequests !== blocks || cur0.blocksAt !== posted) Object.assign(cur0, { blocksRequests: blocks, blocksAt: posted });
      this.profilesChanged();
    }
    const p = dm.profile;
    if (!p) return;
    const at = num(p.lastUpdateSeconds ?? 0) * 1000 || posted;
    const cur = this.profiles.get(sender);
    if (cur && cur.at >= at) return;
    const next: CommunityProfile = { name: cur?.name, avatar: cur?.avatar, at, server: r.pubkey, blocksRequests: cur?.blocksRequests, blocksAt: cur?.blocksAt };
    const name = p.displayName?.trim();
    if (name) next.name = name.slice(0, 100);
    const url = p.profilePicture || '';
    if (url && dm.profileKey?.length === 32) {
      if (!next.avatar || next.avatar.url !== url || toHex(next.avatar.key) !== toHex(dm.profileKey)) {
        next.avatar = { url, key: dm.profileKey.slice(), state: 'pending' };
        this.profiles.set(sender, next);
        this.queueAvatar(sender);
      }
    } else if (num(p.lastUpdateSeconds ?? 0) && next.avatar) {
      // (a profile with a time and no picture: it was removed)
      next.avatar = undefined;
      void this.client.vault.delete(`avatar:${sender}`).catch(() => undefined);
    }
    this.profiles.set(sender, next);
    this.profilesChanged();
    if (this.profiles.size > MAX_PROFILES) {
      const oldest = [...this.profiles].sort((a, b) => a[1].at - b[1].at).slice(0, this.profiles.size - MAX_PROFILES);
      for (const [k, v] of oldest) {
        this.profiles.delete(k);
        if (v.avatar) void this.client.vault.delete(`avatar:${k}`).catch(() => undefined);
      }
    }
  }

  /** members' pictures are downloaded a few at a time (session-desktop AvatarDownloadJob) */
  private queueAvatar(id: string) {
    if (!this.avatarQueue.includes(id)) this.avatarQueue.push(id);
    this.pumpAvatars();
  }

  private pumpAvatars() {
    while (this.started && this.avatarsActive < 2 && this.avatarQueue.length) {
      const id = this.avatarQueue.shift()!;
      if (!this.profiles.get(id)?.avatar) continue;
      this.avatarsActive++;
      void this.client.downloadAvatar(id).finally(() => {
        this.avatarsActive--;
        this.pumpAvatars();
      });
    }
  }

  /** session-desktop handleOpenGroupMessageReactions: the server's reactions, who (as far as it lists them) and how many */
  private applyReactions(m: Message, reactions: NonNullable<SogsMessage['reactions']>, me: string) {
    const entries = Object.entries(reactions).filter(([, v]) => v && typeof v === 'object' && (v.count ?? 0) > 0);
    if (!entries.length) {
      m.reactions = undefined;
      m.reactionCounts = undefined;
      return;
    }
    entries.sort((a, b) => (a[1].index ?? 0) - (b[1].index ?? 0));
    const who: Record<string, Array<string>> = {};
    const counts: Record<string, number> = {};
    for (const [key, v] of entries) {
      let emoji = key;
      try {
        emoji = decodeURI(key);
      } catch {
        /* as it is */
      }
      let list = (v.reactors ?? []).filter((x): x is string => typeof x === 'string' && x !== me);
      if (v.you) {
        // (when we are among them, the server lists us and one fewer of the others)
        if (list.length === REACTORS) list = list.slice(0, REACTORS - 1);
        list.unshift(me);
      }
      who[emoji] = list;
      counts[emoji] = Math.max(v.count ?? 0, list.length);
    }
    m.reactions = who;
    m.reactionCounts = counts;
  }

  // ------------------------------------------------- messages with people met in communities

  /** the Account ID behind a blinded ID, if we learnt it (they wrote to us, or we merged their conversation) */
  resolveBlinded(blindedId: string): string | undefined {
    return this.known.get(blindedId)?.sessionId;
  }

  /** @internal a blinded ID turned out to be this Account ID */
  learnBlinded(blindedId: string, sessionId: string, serverPubkey: string) {
    const cur = this.known.get(blindedId);
    if (cur?.sessionId === sessionId && cur.server === serverPubkey) return;
    this.known.set(blindedId, { sessionId, server: serverPubkey });
    this.dirty();
  }

  /** the blinded conversations (15…) of this Account ID (session-desktop findCachedBlindedMatchOrLookupOnAllServers) */
  blindedConversationsOf(sessionId: string): Array<string> {
    const out: Array<string> = [];
    for (const c of this.client.convos.values()) {
      if (!isBlindedId(c.id) || !c.blindedServer) continue;
      const known = this.known.get(c.id);
      if (known ? known.sessionId === sessionId : blind15IdsOf(sessionId, fromHex(c.blindedServer.pubkey)).includes(c.id)) out.push(c.id);
    }
    return out;
  }

  /** whether someone of a community takes message requests (session-desktop useHasDisabledBlindedMsgRequests) */
  takesRequests(blindedId: string): boolean {
    return !this.profiles.get(blindedId)?.blocksRequests;
  }

  /**
   * Inbox: message requests from community members, with their Account ID (they reveal it), handed
   * to the 1:1 messages; outbox: what we sent to blinded IDs, from here or our other devices
   * (session-desktop handleInboxOutboxMessages).
   */
  private async handleBox(r: RoomState, list: Array<BoxMessage>, outbox: boolean): Promise<boolean> {
    const base = r.base;
    const box = this.boxes.get(base) ?? { inbox: 0, outbox: 0 };
    const me = this.ourId(r);
    let changed = false;
    for (const m of [...list].sort((a, b) => a.id - b.id)) {
      if (typeof m.id !== 'number') continue;
      if (outbox) box.outbox = Math.max(box.outbox, m.id);
      else box.inbox = Math.max(box.inbox, m.id);
      const sender = m.sender ?? '';
      const recipient = m.recipient ?? '';
      if (!m.message || !isBlindedId(sender) || !isBlindedId(recipient) || typeof m.posted_at !== 'number') continue;
      if ((outbox ? sender : recipient) !== me) continue;
      let decoded;
      try {
        decoded = decodeCommunityInbox(this.client.id, r.pubkey, sender, recipient, fromBase64(m.message));
      } catch (e) {
        this.client.log('info', `community inbox message ${m.id}: ${(e as Error).message}`);
        continue;
      }
      const posted = Math.floor(m.posted_at * 1000);
      const sig = num(decoded.content.sigTimestamp ?? 0);
      if (sig && Math.abs(posted - sig) > CLOCK_WINDOW_MS) continue;
      try {
        if (outbox) changed = this.client.receiveOutboxMessage(recipient, { base, pubkey: r.pubkey, origin: r.id }, posted, decoded.content) || changed;
        else {
          this.learnBlinded(sender, decoded.senderSessionId, r.pubkey);
          changed = (await this.client.receiveInboxMessage(decoded.senderSessionId, posted, decoded.content, decoded.contentBytes)) || changed;
        }
      } catch (e) {
        this.client.log('warn', `community ${outbox ? 'outbox' : 'inbox'} message ${m.id}: ${(e as Error).message}`);
      }
    }
    this.boxes.set(base, box);
    this.dirty();
    return changed;
  }

  /** POST /inbox/{blinded ID}: a message to someone met in a community (session-desktop sendBlindedMessageRequest) */
  async sendToBlinded(server: { base: string; pubkey: string }, recipient: string, content: Uint8Array, sentAt: number): Promise<{ id: number; posted: number }> {
    const data = encodeCommunityInbox(this.client.id, server.pubkey, recipient, content);
    const r = await sogsRequest(this.client.net, this.client.id, server, {
      method: 'POST',
      path: `/inbox/${recipient}`,
      // (session-desktop toBlindedMessageRequestJson)
      json: { message: toBase64(data), timestamp: sentAt, signature: toBase64(blind15Sign(this.client.id.edSk, fromHex(server.pubkey), data)) },
    });
    // (session-pysogs send_inbox: 404 when that server does not know them, or takes no such messages)
    if (r.code === 404) throw new Error('The community server could not deliver it: it does not know this person, or does not deliver messages to blinded IDs.');
    const res = r.json as { id?: number; posted_at?: number } | undefined;
    if (r.code < 200 || r.code > 299 || typeof res?.id !== 'number' || typeof res.posted_at !== 'number') throw new Error(`The community server did not take the message (it answered ${r.code}).`);
    return { id: res.id, posted: Math.floor(res.posted_at * 1000) };
  }

  /** the server of a joined room that a blinded ID belongs to */
  serverOfRoom(roomId: string): { base: string; pubkey: string } | undefined {
    const r = this.rooms.get(roomId);
    return r ? { base: r.base, pubkey: r.pubkey } : undefined;
  }

  // ------------------------------------------------------------------------------ sending

  /** Posts a message, its files uploaded to the room first (session-desktop sendToOpenGroupV2, uploadV3). */
  async send(msg: Message) {
    const r = this.rooms.get(msg.convoId);
    if (!r) throw new Error('You are not a member of this community');
    if (!r.write) throw new Error("You don't have write permissions in this community");
    if (msg.attachments.length && !r.upload) throw new Error('You cannot send attachments in this community');
    const pointers: Array<M.OutgoingPointer> = [];
    const files: Array<string> = [];
    for (const a of msg.attachments) {
      if (!a.url) {
        a.state = 'uploading';
        this.client.emit();
        const data = await this.client.vault.getBytes(`att:${a.id}`);
        if (!data) throw new Error('attachment data missing');
        // (files in communities are public: not encrypted, not padded)
        const up = await sogsJson<{ id?: number }>(this.client.net, this.client.id, this.server(r), {
          method: 'POST',
          path: `/room/${r.room}/file`,
          bytes: data,
          timeoutMs: 60_000,
          attempts: 2,
        });
        if (typeof up?.id !== 'number') throw new Error('the community server did not store the file');
        a.url = `${r.base}/room/${r.room}/file/${up.id}`;
        a.size = data.length;
      }
      a.state = 'ready';
      const fileId = a.url.split('/').pop() ?? '';
      files.push(fileId);
      pointers.push({
        deprecatedId: /^\d{1,15}$/.test(fileId) ? Number(fileId) : 0,
        contentType: a.contentType,
        key: new Uint8Array(0),
        size: a.size,
        fileName: a.fileName,
        flags: a.flags,
        width: a.width,
        height: a.height,
        caption: a.caption,
        url: a.url,
      });
    }
    this.client.touchMessages(msg.convoId);
    const content = M.visibleMessage({
      sentAt: msg.sentAt,
      body: msg.body,
      attachments: pointers,
      quote: msg.quote,
      profile: this.client.outgoingProfile(),
      expiration: { mode: 'off', seconds: 0 },
      // (session-desktop OpenGroupVisibleMessage: "Community Message Requests" off)
      blocksCommunityMessageRequests: !this.client.settings.communityMessageRequests,
    });
    const posted = await sogsJson<{ id?: number; seqno?: number; posted?: number }>(this.client.net, this.client.id, this.server(r), {
      method: 'POST',
      path: `/room/${r.room}/message`,
      json: signedPost(this.client.id, r.pubkey, encodeCommunityMessage(content), msg.sentAt, files),
    });
    if (typeof posted?.id !== 'number') throw new Error('the community server did not store the message');
    msg.serverId = posted.id;
    msg.status = 'sent';
    msg.error = undefined;
    msg.author = this.ourId(r);
    // quotes refer to the server's time (session-desktop handlePublicMessageSentSuccess)
    if (typeof posted.posted === 'number') this.client.moveMessage(msg, Math.floor(posted.posted * 1000));
  }

  /** PUT or DELETE /room/…/reaction/{id}/{emoji} (session-desktop sendSogsReactionOnionV4); shown at once. */
  async react(msg: Message, emoji: string, remove: boolean) {
    const r = this.rooms.get(msg.convoId);
    if (!r || msg.serverId === undefined) throw new Error('This message cannot be reacted to yet');
    const me = this.ourId(r);
    const before = { reactions: msg.reactions, counts: msg.reactionCounts };
    const who = { ...(msg.reactions ?? {}) };
    const counts = { ...(msg.reactionCounts ?? {}) };
    const had = (who[emoji] ?? []).includes(me);
    const list = (who[emoji] ?? []).filter(x => x !== me);
    if (!remove) list.unshift(me);
    const n = Math.max(0, (counts[emoji] ?? (who[emoji] ?? []).length) + (remove ? (had ? -1 : 0) : had ? 0 : 1));
    if (n > 0) {
      who[emoji] = list;
      counts[emoji] = Math.max(n, list.length);
    } else {
      delete who[emoji];
      delete counts[emoji];
    }
    msg.reactions = Object.keys(who).length ? who : undefined;
    msg.reactionCounts = Object.keys(counts).length ? counts : undefined;
    this.client.touchMessages(msg.convoId);
    this.client.emit();
    try {
      const res = await sogsRequest(this.client.net, this.client.id, this.server(r), {
        method: remove ? 'DELETE' : 'PUT',
        path: `/room/${r.room}/reaction/${msg.serverId}/${emoji}`,
        timeoutMs: 15_000,
      });
      if (res.code < 200 || res.code > 299) throw new Error(`the server answered ${res.code}`);
    } catch (e) {
      // (the next poll would not bring it back: nothing changed on the server)
      msg.reactions = before.reactions;
      msg.reactionCounts = before.counts;
      this.client.touchMessages(msg.convoId);
      this.client.emit();
      throw new Error(`The reaction was not saved: ${(e as Error).message}`);
    }
  }

  /** Our own messages, or anyone's for a moderator (session-desktop deleteSogsMessageByServerIds). */
  canDelete(msg: Message): boolean {
    return msg.serverId !== undefined && (msg.outgoing || this.isModerator(msg.convoId));
  }

  async deleteMessage(msg: Message) {
    const r = this.rooms.get(msg.convoId);
    if (!r || msg.serverId === undefined) throw new Error('This message is not on the community server');
    const res = await sogsRequest(this.client.net, this.client.id, this.server(r), { method: 'DELETE', path: `/room/${r.room}/message/${msg.serverId}` });
    if (res.code !== 200 && res.code !== 404) throw new Error(`The message was not deleted (the server answered ${res.code})`);
    this.client.dropMessage(msg);
    this.client.emit();
  }

  /**
   * Moderators: bans someone from the room, and with `deleteAll` deletes all their messages there
   * (session-desktop sogsV3BanUser: one /sequence). `who`: their blinded or Account ID.
   */
  async ban(roomId: string, who: string, deleteAll: boolean) {
    const r = this.rooms.get(roomId);
    if (!r) throw new Error('You are not a member of this community');
    if (!/^(05|15|25)[0-9a-f]{64}$/.test(who)) throw new Error('This Account ID is invalid. Please check and try again.');
    const reqs: Array<SubRequest> = [{ method: 'POST', path: `/user/${who}/ban`, json: { rooms: [r.room] } }];
    if (deleteAll) reqs.push({ method: 'DELETE', path: `/room/${r.room}/all/${who}` });
    const res = await sogsBatch(this.client.net, this.client.id, this.server(r), reqs, 'sequence', 15_000);
    if (!(res[0]?.code >= 200 && res[0].code <= 299)) throw new Error(`Failed to ban user (the server answered ${res[0]?.code ?? 'nothing'})`);
    if (deleteAll) {
      for (const m of [...this.client.getMessages(roomId)]) if (m.author === who) this.client.dropMessage(m);
      this.client.emit();
    }
  }

  /** Moderators: lifts a ban (session-desktop sogsV3UnbanUser). */
  async unban(roomId: string, who: string) {
    const r = this.rooms.get(roomId);
    if (!r) throw new Error('You are not a member of this community');
    if (!/^(05|15|25)[0-9a-f]{64}$/.test(who)) throw new Error('This Account ID is invalid. Please check and try again.');
    const res = await sogsBatch(this.client.net, this.client.id, this.server(r), [{ method: 'POST', path: `/user/${who}/unban`, json: { rooms: [r.room] } }], 'batch', 15_000);
    if (!(res[0]?.code >= 200 && res[0].code <= 299)) throw new Error(`Failed to unban user (the server answered ${res[0]?.code ?? 'nothing'})`);
  }

  /** only admins can promote, demote and edit the room (session-desktop useWeAreAdmin); moderators cannot */
  isAdmin(roomId: string): boolean {
    const r = this.rooms.get(roomId);
    return !!r && this.role(roomId, this.ourId(r)) === 'admin';
  }

  /**
   * Admins: make people admins of the room, or no longer (session-desktop sogsV3AddAdmin /
   * sogsV3RemoveAdmins: admin and moderator, visible, this room only), up to 20 at a time.
   */
  async setAdmins(roomId: string, ids: Array<string>, admin: boolean) {
    const r = this.rooms.get(roomId);
    if (!r) throw new Error('You are not a member of this community');
    const list = [...new Set(ids.map(x => x.trim().toLowerCase()).filter(Boolean))];
    if (!list.length || list.some(x => !/^(05|15|25)[0-9a-f]{64}$/.test(x))) throw new Error('This Account ID is invalid. Please check and try again.');
    if (list.length > MAX_SUBREQUESTS) throw new Error(`Up to ${MAX_SUBREQUESTS} Account IDs can be specified at a time.`);
    const res = await sogsBatch(
      this.client.net,
      this.client.id,
      this.server(r),
      list.map(id => ({ method: 'POST' as const, path: `/user/${id}/moderator`, json: { rooms: [r.room], global: false, visible: true, admin, moderator: admin } })),
      'batch',
      15_000
    );
    const failed = list.filter((_, i) => !(res[i]?.code >= 200 && res[i].code <= 299));
    // (the room's new admins come with the next poll)
    this.pollNow();
    if (failed.length) throw new Error(admin ? 'Admin promotion failed' : `Failed to remove ${failed.map(x => this.client.authorName(x)).join(', ')} as Admin.`);
  }

  /** Admins: the room's name and description (session-desktop changeRoomDetailsSogsV3), as libsession limits groups' */
  async updateRoom(roomId: string, change: { name?: string; description?: string }) {
    const r = this.rooms.get(roomId);
    if (!r) throw new Error('You are not a member of this community');
    const json: Record<string, string> = {};
    if (change.name !== undefined) {
      const name = change.name.trim();
      if (!name) throw new Error('Please enter a community name');
      if (utf8(name).length > 100) throw new Error('Please enter a shorter community name');
      json.name = name;
    }
    if (change.description !== undefined) {
      const description = change.description.trim();
      if (utf8(description).length > 600) throw new Error('Please enter a shorter community description');
      json.description = description;
    }
    if (!Object.keys(json).length) return;
    await this.putRoom(r, json);
  }

  /** Admins: the room's picture: uploaded to the room, then set (session-desktop uploadImageForRoomSogsV3) */
  async setRoomImage(roomId: string, data: Uint8Array) {
    const r = this.rooms.get(roomId);
    if (!r) throw new Error('You are not a member of this community');
    const up = await sogsJson<{ id?: number }>(this.client.net, this.client.id, this.server(r), { method: 'POST', path: `/room/${r.room}/file`, bytes: data, timeoutMs: 60_000, attempts: 2 });
    if (typeof up?.id !== 'number') throw new Error('the community server did not store the picture');
    await this.putRoom(r, { image: up.id });
  }

  private async putRoom(r: RoomState, json: Record<string, unknown>) {
    const res = await sogsBatch(this.client.net, this.client.id, this.server(r), [{ method: 'PUT', path: `/room/${r.room}`, json }], 'batch', 30_000);
    if (!(res[0]?.code >= 200 && res[0].code <= 299)) throw new Error(`The community was not updated (the server answered ${res[0]?.code ?? 'nothing'})`);
    this.pollNow();
  }

  /** Moderators: removes every reaction of one emoji from a message (session-desktop deleteReaction, "Clear All") */
  async clearReactions(msg: Message, emoji: string) {
    const r = this.rooms.get(msg.convoId);
    if (!r || msg.serverId === undefined) throw new Error('This message is not on the community server');
    const res = await sogsBatch(this.client.net, this.client.id, this.server(r), [{ method: 'DELETE', path: `/room/${r.room}/reactions/${msg.serverId}/${emoji}` }], 'batch', 15_000);
    if (!(res[0]?.code >= 200 && res[0].code <= 299)) throw new Error(`The reactions were not cleared (the server answered ${res[0]?.code ?? 'nothing'})`);
    const who = { ...(msg.reactions ?? {}) };
    const counts = { ...(msg.reactionCounts ?? {}) };
    delete who[emoji];
    delete counts[emoji];
    msg.reactions = Object.keys(who).length ? who : undefined;
    msg.reactionCounts = Object.keys(counts).length ? counts : undefined;
    this.client.touchMessages(msg.convoId);
    this.client.emit();
  }

  // -------------------------------------------------------------------------------- files

  /**
   * A file of a room, by the last part of its URL (session-desktop downloadAttachmentSogsV3: the
   * file ID, fetched from the room). Not encrypted; anything past its size is padding.
   */
  async downloadFile(roomId: string, url: string, size: number | null): Promise<Uint8Array> {
    const r = this.rooms.get(roomId);
    if (!r) throw new Error('You are not a member of this community');
    let fileId = '';
    try {
      fileId = new URL(url).pathname.split('/').filter(Boolean).pop() ?? '';
    } catch {
      fileId = '';
    }
    if (!/^\d{1,20}$/.test(fileId)) throw new Error('This file is not on a community server');
    const res = await sogsRequest(this.client.net, this.client.id, this.server(r), { method: 'GET', path: `/room/${r.room}/file/${fileId}`, timeoutMs: 60_000 });
    if (res.code === 404) throw new CommunityFileGoneError();
    if (res.code !== 200 || !res.body.length) throw new Error(`file download failed (${res.code})`);
    let data = res.body;
    if (size && data.length !== size) {
      if (data.length < size) throw new Error(`the file has ${data.length} bytes instead of ${size}`);
      data = data.slice(0, size);
    }
    return data;
  }

  /** the room image, unless it is the one stored or it failed a short while ago */
  private maybeFetchImage(r: RoomState) {
    if (r.imageId === r.imageStored || !this.started) return;
    const f = this.imageFailures.get(r.id);
    if (f && f.next > Date.now()) return;
    void this.fetchImage(r);
  }

  /** The room image as the conversation's picture (session-desktop sogsV3FetchPreviewAndSaveIt). */
  private fetchImage(r: RoomState): Promise<void> {
    const running = this.images.get(r.id);
    if (running) return running;
    const p = (async () => {
      const imageId = r.imageId;
      if (imageId === undefined) {
        if (r.imageStored !== undefined) {
          r.imageStored = undefined;
          this.dirty();
          await this.client.setConvoPicture(r.id, null);
        }
        return;
      }
      const url = `${r.base}/room/${r.room}/file/${imageId}`;
      const data = await this.downloadFile(r.id, url, null);
      if (this.rooms.get(r.id) !== r || r.imageId !== imageId) return;
      await this.client.setConvoPicture(r.id, { url, data });
      r.imageStored = imageId;
      this.imageFailures.delete(r.id);
      this.dirty();
    })()
      .catch(e => {
        const n = (this.imageFailures.get(r.id)?.count ?? 0) + 1;
        this.imageFailures.set(r.id, { count: n, next: Date.now() + Math.min(3600_000, 60_000 * 2 ** (n - 1)) });
        this.client.log('warn', `room image of ${r.id}: ${(e as Error).message}`);
      })
      .finally(() => this.images.delete(r.id));
    this.images.set(r.id, p);
    return p;
  }

  // ------------------------------------------------------------------- Session's own rooms

  /** The rooms of Session's server, offered when joining (session-desktop getAllRoomInfos: without our blinded ID). */
  async defaultRooms(): Promise<Array<DefaultRoom>> {
    const server = { base: SESSION_SOGS.base, pubkey: SESSION_SOGS.pubkey };
    const rooms = await sogsJson<Array<{ token?: string; name?: string; description?: string; active_users?: number; image_id?: number }>>(this.client.net, this.client.id, server, {
      method: 'GET',
      path: '/rooms',
      anonymous: true,
      timeoutMs: 15_000,
    });
    return (Array.isArray(rooms) ? rooms : [])
      .filter(x => typeof x?.token === 'string' && typeof x.name === 'string')
      .flatMap(x => {
        try {
          canonicalRoom(x.token!);
        } catch {
          return [];
        }
        return [
          {
            token: x.token!,
            name: x.name!,
            description: x.description,
            activeUsers: x.active_users,
            imageId: typeof x.image_id === 'number' ? x.image_id : undefined,
            url: communityUrl({ base: SESSION_SOGS.base, room: x.token!, pubkey: SESSION_SOGS.pubkey }),
          },
        ];
      });
  }

  /** The image of one of Session's rooms, for that list (also without our blinded ID). */
  async defaultRoomImage(token: string, imageId: number): Promise<Uint8Array | undefined> {
    canonicalRoom(token);
    const server = { base: SESSION_SOGS.base, pubkey: SESSION_SOGS.pubkey };
    const res = await sogsRequest(this.client.net, this.client.id, server, { method: 'GET', path: `/room/${token}/file/${Math.trunc(imageId)}`, anonymous: true, timeoutMs: 20_000 });
    return res.code === 200 && res.body.length ? res.body : undefined;
  }
}
