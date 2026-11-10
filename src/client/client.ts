// The Session client: wires identity + encrypted vault + onion network together and implements the
// messaging behaviour of the official apps (session-desktop is the reference for every rule here).
import {
  AttachmentDomain,
  attachmentDecrypt,
  attachmentEncrypt,
  legacyDecryptAttachment,
  legacyDecryptProfile,
  unpadToSize,
} from '../core/attachments';
import { fromBase64, fromHex, randomBytes, toBase64, toHex, utf8 } from '../core/bytes';
import {
  ConfigNamespace,
  parseConfigMessages,
  readContacts,
  readUserProfile,
  type ParsedConfig,
} from '../core/config';
import { btDict, btInt } from '../core/bt';
import { Identity, identityFromSeed, isSessionId } from '../core/keys';
import { mnEncode } from '../core/mnemonic';
import { SessionProtos, num } from '../core/proto';
import { decode1o1, encodeFor1o1, hasUnknownContentType, isNewerFormat, type Decoded1o1 } from '../core/protocol';
import { sodium } from '../core/sodium';
import type { Vault } from '../core/vault';
import {
  FileNotFoundError,
  downloadFromFileServer,
  parseFileUrl,
  uploadToFileServer,
} from '../core/net/fileServer';
import { Network, type NetLog, type NetState } from '../core/net/network';
import { NS, TTL, deleteHashesRequest, expireRequest, maxSizeMap, retrieveRequest, storeRequest, type RetrievedMessage } from '../core/net/swarmApi';
import type { Snode, Transport } from '../core/net/types';
import * as M from './messages';
import { GroupManager, type GroupState } from './groups';
import { isGroupId, readUserGroups } from '../core/groups';
import {
  DEFAULT_SETTINGS,
  type AccountRecord,
  type Attachment,
  type Conversation,
  type ExpirationMode,
  type Message,
  type NetStatus,
  type OutgoingFile,
  type Settings,
} from './types';

export type ClientHooks = {
  log?: NetLog;
  notify?: (n: { title: string; body: string; convoId: string }) => void;
  isVisible?: () => boolean;
};

type PollState = { lastHashes: Record<string, string>; seen: Array<[string, number]> };
type RawConfig = { hash: string; data: string; expiresAt: number };
type ConfigState = {
  applied: Record<number, number>;
  raw: Record<number, Array<RawConfig>>;
  /** last applied per-contact config values, so changes are applied edge-triggered */
  contacts: Record<string, { blocked: boolean; priority: number; exp: string }>;
  pendingGroups?: number;
  pendingCommunities?: number;
};

const POLL_ACTIVE_MS = 3000;
const POLL_BACKGROUND_MS = 15000;
const USER_NAMESPACES = [NS.Default, NS.UserProfile, NS.Contacts, NS.UserGroups, NS.ConvoInfoVolatile];

function uuid() {
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = toHex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function expirationFromContent(c: SessionProtos.Content): { mode: ExpirationMode; seconds: number } {
  const t = c.expirationTimer ?? 0;
  if (!t) return { mode: 'off', seconds: 0 };
  if (c.expirationType === SessionProtos.Content.ExpirationType.DELETE_AFTER_SEND) return { mode: 'deleteAfterSend', seconds: t };
  if (c.expirationType === SessionProtos.Content.ExpirationType.DELETE_AFTER_READ) return { mode: 'deleteAfterRead', seconds: t };
  return { mode: 'off', seconds: 0 };
}

export class SessionClient {
  readonly id: Identity;
  readonly net: Network;
  readonly groups: GroupManager;
  account: AccountRecord;
  settings: Settings = { ...DEFAULT_SETTINGS };
  convos = new Map<string, Conversation>();
  messages = new Map<string, Array<Message>>();
  typing = new Map<string, number>();
  netStatus: NetStatus = 'starting';
  lastError: string | null = null;
  /** true while the initial history/profile/contacts download after sign-in is running */
  restoring = false;
  version = 0;

  private listeners = new Set<() => void>();
  private poll: PollState = { lastHashes: {}, seen: [] };
  private seen = new Map<string, number>();
  private configs: ConfigState = { applied: {}, raw: {}, contacts: {} };
  private dirty = new Set<string>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private flushing: Promise<void> | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  private pollNodeIdx = 0;
  private consecutiveFailures = 0;
  private downloads = new Map<string, Promise<void>>();
  private lastTypingSent = new Map<string, number>();
  private pollingNow: Promise<void> | null = null;

  private constructor(
    private readonly vault: Vault,
    transport: Transport,
    account: AccountRecord,
    private readonly hooks: ClientHooks
  ) {
    this.account = account;
    this.id = identityFromSeed(account.seed);
    this.net = new Network(transport, hooks.log);
    this.net.onChange = () => this.markDirty('net');
    this.groups = new GroupManager(this);
  }

  // ===================================================================== lifecycle

  static async createAccount(
    vault: Vault,
    transport: Transport,
    seed: Uint8Array,
    opts: { displayName?: string; restoring: boolean },
    hooks: ClientHooks = {}
  ): Promise<SessionClient> {
    const nowS = Math.floor(Date.now() / 1000);
    const account: AccountRecord = {
      seed,
      createdAt: Date.now(),
      displayName: opts.displayName ?? '',
      profileUpdatedAt: opts.displayName ? nowS : 0,
      restoring: opts.restoring,
    };
    await vault.putJSON('account', account);
    await vault.putJSON('settings', DEFAULT_SETTINGS);
    return SessionClient.load(vault, transport, hooks);
  }

  static async load(vault: Vault, transport: Transport, hooks: ClientHooks = {}): Promise<SessionClient> {
    const account = await vault.getJSON<AccountRecord>('account');
    if (!account) throw new Error('No account in this vault');
    const c = new SessionClient(vault, transport, account, hooks);
    await c.loadState();
    return c;
  }

  private async loadState() {
    this.settings = { ...DEFAULT_SETTINGS, ...((await this.vault.getJSON<Settings>('settings')) ?? {}) };
    const convos = (await this.vault.getJSON<Array<Conversation>>('convos')) ?? [];
    for (const c of convos) this.convos.set(c.id, c);
    await Promise.all(
      convos.map(async c => {
        const msgs = (await this.vault.getJSON<Array<Message>>(`msgs:${c.id}`)) ?? [];
        this.messages.set(c.id, msgs);
      })
    );
    this.net.importState(await this.vault.getJSON<NetState>('net'));
    this.poll = (await this.vault.getJSON<PollState>('poll')) ?? { lastHashes: {}, seen: [] };
    const now = Date.now();
    this.seen = new Map(this.poll.seen.filter(([, exp]) => exp > now));
    this.configs = (await this.vault.getJSON<ConfigState>('configs')) ?? { applied: {}, raw: {}, contacts: {} };
    this.configs.contacts ??= {};
    this.groups.load(await this.vault.getJSON<Array<GroupState>>('groups'));
    this.restoring = !!this.account.restoring;
    this.ensureNoteToSelf();
    // anything left in "sending" state from a previous run failed
    for (const msgs of this.messages.values()) {
      for (const m of msgs) {
        if (m.status === 'sending') m.status = 'failed';
        for (const a of m.attachments) if (a.state === 'uploading' || a.state === 'downloading') a.state = a.local ? 'ready' : 'pending';
      }
    }
  }

  start() {
    this.stopped = false;
    this.netStatus = 'connecting';
    this.emit();
    this.tickTimer = setInterval(() => this.tick(), 1000);
    void this.pollLoop();
    void this.maintainAvatar().catch(() => undefined);
  }

  async stop() {
    this.stopped = true;
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (this.tickTimer) clearInterval(this.tickTimer);
    await this.flush();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** @internal */
  emit() {
    this.version++;
    for (const l of this.listeners) {
      try {
        l();
      } catch (e) {
        this.log('error', `listener: ${(e as Error).message}`);
      }
    }
  }

  /** @internal */
  log(level: 'debug' | 'info' | 'warn' | 'error', msg: string) {
    this.hooks.log?.(level, msg);
  }

  // ===================================================================== persistence

  /** @internal */
  markDirty(key: string) {
    this.dirty.add(key);
    if (!this.flushTimer) this.flushTimer = setTimeout(() => void this.flush(), 400);
  }

  async flush(): Promise<void> {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.flushing) await this.flushing;
    if (!this.dirty.size) return;
    const keys = [...this.dirty];
    this.dirty.clear();
    this.flushing = (async () => {
      const entries: Array<[string, unknown]> = [];
      for (const k of keys) {
        if (k === 'account') entries.push(['account', this.account]);
        else if (k === 'settings') entries.push(['settings', this.settings]);
        else if (k === 'convos') entries.push(['convos', [...this.convos.values()]]);
        else if (k === 'net') entries.push(['net', this.net.exportState()]);
        else if (k === 'poll') {
          this.poll.seen = [...this.seen.entries()];
          entries.push(['poll', this.poll]);
        } else if (k === 'configs') entries.push(['configs', this.configs]);
        else if (k.startsWith('msgs:')) entries.push([k, this.messages.get(k.slice(5)) ?? []]);
      }
      try {
        await this.vault.putManyJSON(entries);
      } catch (e) {
        this.log('error', `failed to persist state: ${(e as Error).message}`);
        for (const k of keys) this.dirty.add(k);
      }
    })().finally(() => {
      this.flushing = null;
    });
    await this.flushing;
  }

  /** @internal */
  touchConvo(c: Conversation) {
    this.convos.set(c.id, c);
    this.markDirty('convos');
  }

  /** @internal */
  touchMessages(convoId: string) {
    this.markDirty(`msgs:${convoId}`);
  }

  // ===================================================================== accessors

  get sessionId() {
    return this.id.sessionId;
  }

  recoveryPassword(): string {
    return mnEncode(toHex(this.account.seed.subarray(0, 16)));
  }

  conversationList(): Array<Conversation> {
    return [...this.convos.values()]
      .filter(c => !c.hidden && c.approved && !c.blocked)
      .sort((a, b) => b.priority - a.priority || b.lastActivity - a.lastActivity);
  }

  requestList(): Array<Conversation> {
    return [...this.convos.values()]
      .filter(c => !c.hidden && !c.approved && !c.blocked && ((this.messages.get(c.id)?.length ?? 0) > 0 || (isGroupId(c.id) && !!this.groups.get(c.id))))
      .sort((a, b) => b.lastActivity - a.lastActivity);
  }

  blockedList(): Array<Conversation> {
    return [...this.convos.values()].filter(c => c.blocked);
  }

  displayName(convoId: string): string {
    if (convoId === this.sessionId) return 'Note to Self';
    const c = this.convos.get(convoId);
    if (isGroupId(convoId)) return c?.name || this.groups.get(convoId)?.name || 'Group';
    return c?.nickname || c?.name || `${convoId.slice(0, 4)}…${convoId.slice(-4)}`;
  }

  authorName(sessionId: string): string {
    if (sessionId === this.sessionId) return this.account.displayName || 'You';
    const c = this.convos.get(sessionId);
    return c?.nickname || c?.name || `${sessionId.slice(0, 4)}…${sessionId.slice(-4)}`;
  }

  getMessages(convoId: string): Array<Message> {
    return this.messages.get(convoId) ?? [];
  }

  findMessageById(id: string): Message | undefined {
    for (const msgs of this.messages.values()) {
      const m = msgs.find(x => x.id === id);
      if (m) return m;
    }
    return undefined;
  }

  /** @internal */
  findMessage(convoId: string, author: string, sentAt: number): Message | undefined {
    return this.messages.get(convoId)?.find(m => m.author === author && m.sentAt === sentAt);
  }

  totalUnread(): number {
    let n = 0;
    for (const c of this.conversationList()) n += c.unread;
    return n;
  }

  configNotice(): string | null {
    const g = this.configs.pendingGroups ?? 0;
    const o = this.configs.pendingCommunities ?? 0;
    if (!g && !o) return null;
    return `${g ? `${g} group${g > 1 ? 's' : ''}` : ''}${g && o ? ' and ' : ''}${o ? `${o} communit${o > 1 ? 'ies' : 'y'}` : ''} from your account ${g + o > 1 ? 'are' : 'is'} not shown: communities are not supported by this web client yet.`;
  }

  private newConvo(id: string): Conversation {
    const now = Date.now();
    return {
      id,
      profileUpdatedAt: 0,
      approved: false,
      approvedMe: false,
      blocked: false,
      hidden: false,
      priority: 0,
      expirationMode: 'off',
      expirationSeconds: 0,
      lastActivity: now,
      lastReadTs: 0,
      unread: 0,
      createdAt: now,
    };
  }

  /** @internal */
  getOrCreateConvo(id: string): Conversation {
    let c = this.convos.get(id);
    if (!c) {
      c = this.newConvo(id);
      this.convos.set(id, c);
      this.messages.set(id, this.messages.get(id) ?? []);
      this.markDirty('convos');
    }
    return c;
  }

  private ensureNoteToSelf() {
    const c = this.getOrCreateConvo(this.sessionId);
    c.approved = true;
    c.approvedMe = true;
    c.name = 'Note to Self';
  }

  /** @internal */
  insertMessage(m: Message) {
    const list = this.messages.get(m.convoId) ?? [];
    let i = list.length;
    while (i > 0 && list[i - 1].sentAt > m.sentAt) i--;
    list.splice(i, 0, m);
    this.messages.set(m.convoId, list);
    this.touchMessages(m.convoId);
  }

  // ===================================================================== settings & profile

  updateSettings(patch: Partial<Settings>) {
    this.settings = { ...this.settings, ...patch };
    this.markDirty('settings');
    this.emit();
  }

  setDisplayName(name: string) {
    const trimmed = name.trim().slice(0, 100);
    if (!trimmed) throw new Error('Display name cannot be empty');
    this.account.displayName = trimmed;
    this.account.profileUpdatedAt = Math.floor(this.net.now() / 1000);
    this.markDirty('account');
    this.emit();
  }

  /** Upload a new profile picture (already square/resized by the UI). */
  async setAvatar(data: Uint8Array, contentType: string) {
    const { encrypted, key } = attachmentEncrypt(this.id.seed, data, AttachmentDomain.PROFILE_PIC);
    const up = await uploadToFileServer(this.net, encrypted);
    await this.vault.putBytes('avatar:me', data);
    this.account.avatar = { url: up.url, key, localId: 'avatar:me', contentType, state: 'ready', uploadedAt: Date.now() };
    this.account.profileUpdatedAt = Math.floor(this.net.now() / 1000);
    this.markDirty('account');
    this.emit();
  }

  async removeAvatar() {
    this.account.avatar = undefined;
    await this.vault.delete('avatar:me').catch(() => undefined);
    this.account.profileUpdatedAt = Math.floor(this.net.now() / 1000);
    this.markDirty('account');
    this.emit();
  }

  /** Files on the file server expire; re-upload our avatar well before that (official clients do too). */
  private async maintainAvatar() {
    const a = this.account.avatar;
    if (!a || a.state !== 'ready' || !a.uploadedAt) return;
    if (Date.now() - a.uploadedAt < 10 * 24 * 3600 * 1000) return;
    const data = await this.vault.getBytes('avatar:me');
    if (!data) return;
    const { encrypted, key } = attachmentEncrypt(this.id.seed, data, AttachmentDomain.PROFILE_PIC);
    const up = await uploadToFileServer(this.net, encrypted);
    this.account.avatar = { ...a, url: up.url, key, uploadedAt: Date.now() };
    this.markDirty('account');
  }

  /** @internal */
  outgoingProfile(): M.OutgoingProfile | null {
    const a = this.account;
    if (!a.displayName && !a.avatar) return null;
    return {
      displayName: a.displayName,
      avatarUrl: a.avatar?.url ?? null,
      avatarKey: a.avatar?.key ?? null,
      updatedAtSeconds: a.profileUpdatedAt || Math.floor(this.net.now() / 1000),
    };
  }

  /** @internal profile fields for DataMessage/MessageRequestResponse */
  outgoingProfileProto(): { profile?: SessionProtos.ILokiProfile; profileKey?: Uint8Array } {
    const p = this.outgoingProfile();
    if (!p) return {};
    const profile: SessionProtos.ILokiProfile = { displayName: p.displayName, lastUpdateSeconds: p.updatedAtSeconds };
    if (p.avatarUrl && p.avatarKey?.length === 32) {
      profile.profilePicture = p.avatarUrl;
      return { profile, profileKey: p.avatarKey };
    }
    return { profile };
  }

  /** @internal */
  async storeAvatarBytes(convoId: string, data: Uint8Array) {
    await this.vault.putBytes(`avatar:${convoId}`, data);
    const c = this.convos.get(convoId);
    if (c?.avatar) {
      c.avatar.state = 'ready';
      c.avatar.localId = `avatar:${convoId}`;
    }
  }

  async getAvatarBytes(convoId: string | 'me'): Promise<Uint8Array | undefined> {
    const key = convoId === 'me' || convoId === this.sessionId ? 'avatar:me' : `avatar:${convoId}`;
    return this.vault.getBytes(key);
  }

  /** @internal */
  applyIncomingProfile(convoId: string, profile: SessionProtos.ILokiProfile | null | undefined, profileKey?: Uint8Array | null) {
    if (!profile || convoId === this.sessionId) return;
    const c = this.getOrCreateConvo(convoId);
    const updatedAt = num(profile.lastUpdateSeconds);
    if (updatedAt && updatedAt < c.profileUpdatedAt) return;
    if (!updatedAt && c.profileUpdatedAt && c.name) {
      // legacy client without timestamps: only fill gaps
      if (!c.name && profile.displayName) c.name = profile.displayName;
      return;
    }
    let changed = false;
    if (profile.displayName && profile.displayName !== c.name) {
      c.name = profile.displayName.slice(0, 100);
      changed = true;
    }
    const url = profile.profilePicture || '';
    if (url && profileKey?.length === 32) {
      if (!c.avatar || c.avatar.url !== url || toHex(c.avatar.key) !== toHex(profileKey)) {
        c.avatar = { url, key: profileKey.slice(), state: 'pending' };
        changed = true;
        void this.downloadAvatar(convoId);
      }
    } else if (updatedAt && !url && c.avatar) {
      c.avatar = undefined;
      void this.vault.delete(`avatar:${convoId}`).catch(() => undefined);
      changed = true;
    }
    if (updatedAt) c.profileUpdatedAt = updatedAt;
    if (changed || updatedAt) this.touchConvo(c);
  }

  /** Downloads + decrypts a profile picture (deterministic `#d` or legacy AES-GCM). */
  downloadAvatar(convoId: string): Promise<void> {
    const key = `avatar-dl:${convoId}`;
    const existing = this.downloads.get(key);
    if (existing) return existing;
    const p = (async () => {
      const isMe = convoId === 'me' || convoId === this.sessionId;
      const av = isMe ? this.account.avatar : this.convos.get(convoId)?.avatar;
      if (!av?.url || !av.key) return;
      try {
        const enc = await downloadFromFileServer(this.net, av.url);
        const parsed = parseFileUrl(av.url);
        let data: Uint8Array;
        try {
          data = parsed?.deterministic ? attachmentDecrypt(enc, av.key) : await legacyDecryptProfile(enc, av.key);
        } catch {
          data = parsed?.deterministic ? await legacyDecryptProfile(enc, av.key) : attachmentDecrypt(enc, av.key);
        }
        await this.vault.putBytes(isMe ? 'avatar:me' : `avatar:${convoId}`, data);
        av.localId = isMe ? 'avatar:me' : `avatar:${convoId}`;
        av.state = 'ready';
      } catch (e) {
        this.log('warn', `avatar download failed: ${(e as Error).message}`);
        av.state = 'failed';
      }
      if (isMe) this.markDirty('account');
      else this.markDirty('convos');
      this.emit();
    })().finally(() => this.downloads.delete(key));
    this.downloads.set(key, p);
    return p;
  }

  // ===================================================================== polling

  private async pollLoop() {
    while (!this.stopped) {
      let more = false;
      try {
        more = await this.pollOnce();
        this.consecutiveFailures = 0;
        if (this.netStatus !== 'online') {
          this.netStatus = 'online';
          this.lastError = null;
          this.emit();
        }
      } catch (e) {
        this.consecutiveFailures++;
        this.lastError = (e as Error).message;
        this.log('warn', `poll failed: ${(e as Error).message}`);
        if (this.consecutiveFailures >= 3 && this.netStatus !== 'offline') {
          this.netStatus = 'offline';
          this.emit();
        }
      }
      if (this.stopped) break;
      const visible = this.hooks.isVisible ? this.hooks.isVisible() : true;
      const delay = more ? 50 : this.consecutiveFailures ? Math.min(30000, 2000 * this.consecutiveFailures) : visible ? POLL_ACTIVE_MS : POLL_BACKGROUND_MS;
      await new Promise<void>(resolve => {
        this.pollTimer = setTimeout(resolve, delay);
        this.wakePoll = resolve;
      });
    }
  }

  private wakePoll: (() => void) | null = null;

  /** Triggers an immediate poll (e.g. when the window gets focus). */
  pollNow() {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.wakePoll?.();
  }

  /** Polls our swarm once; returns true if the node indicated more messages are available. */
  async pollOnce(): Promise<boolean> {
    if (this.pollingNow) {
      await this.pollingNow;
      return false;
    }
    let more = false;
    this.pollingNow = (async () => {
      await this.net.syncTime();
      const swarm = await this.net.getSwarm(this.sessionId);
      const preferred = swarm[this.pollNodeIdx++ % swarm.length];
      const sizes = maxSizeMap(USER_NAMESPACES);
      const { node, results } = await this.net.swarmBatch(
        this.sessionId,
        (n: Snode) =>
          USER_NAMESPACES.map(ns => retrieveRequest(this.id, ns, this.poll.lastHashes[`${n.ed25519}:${ns}`] ?? '', this.net.now(), sizes.get(ns))),
        { preferred }
      );
      const byNs = new Map<number, Array<RetrievedMessage>>();
      results.forEach((r, i) => {
        const ns = USER_NAMESPACES[i];
        if (r.code !== 200) {
          this.log('warn', `retrieve ns ${ns} returned ${r.code}`);
          return;
        }
        const msgs = ((r.body.messages as Array<RetrievedMessage>) ?? []).filter(m => m && typeof m.hash === 'string' && typeof m.data === 'string');
        if (r.body.more) more = true;
        if (msgs.length) this.poll.lastHashes[`${node.ed25519}:${ns}`] = msgs[msgs.length - 1].hash;
        byNs.set(ns, msgs);
      });
      this.markDirty('poll');
      // configs first: they carry names, avatars, contacts and read state used by message handling
      for (const ns of [NS.UserProfile, NS.Contacts, NS.ConvoInfoVolatile, NS.UserGroups]) {
        const msgs = byNs.get(ns);
        if (msgs?.length) this.handleConfigMessages(ns, msgs);
      }
      const dms = byNs.get(NS.Default) ?? [];
      for (const m of dms) await this.handleSwarmMessage(m);
      await this.groups.pollAll();
      if (this.restoring && !more) {
        this.restoring = false;
        this.account.restoring = false;
        this.markDirty('account');
        this.log('info', 'account restore finished');
      }
      if (byNs.size) this.emit();
    })().finally(() => {
      this.pollingNow = null;
    });
    await this.pollingNow;
    return more;
  }

  // ===================================================================== configs (read only)

  private handleConfigMessages(ns: number, msgs: Array<RetrievedMessage>) {
    const now = Date.now();
    const raw = (this.configs.raw[ns] ?? []).filter(r => r.expiresAt > now);
    for (const m of msgs) {
      if (!raw.some(r => r.hash === m.hash)) raw.push({ hash: m.hash, data: m.data, expiresAt: m.expiration ?? now + TTL.CONFIG });
    }
    this.configs.raw[ns] = raw.slice(-24);
    this.markDirty('configs');
    let parsed: ParsedConfig | null = null;
    try {
      parsed = parseConfigMessages(
        this.configs.raw[ns].map(r => ({ hash: r.hash, data: fromBase64(r.data) })),
        this.id,
        ns
      );
    } catch (e) {
      this.log('warn', `config ns ${ns} parse failed: ${(e as Error).message}`);
    }
    if (!parsed) return;
    if ((this.configs.applied[ns] ?? -1) >= parsed.seqno) return;
    this.configs.applied[ns] = parsed.seqno;
    try {
      if (ns === ConfigNamespace.UserProfile) this.applyUserProfileConfig(parsed);
      else if (ns === ConfigNamespace.Contacts) this.applyContactsConfig(parsed);
      else if (ns === ConfigNamespace.ConvoInfoVolatile) this.applyConvoInfoConfig(parsed);
      else if (ns === ConfigNamespace.UserGroups) this.applyUserGroupsConfig(parsed);
    } catch (e) {
      this.log('warn', `config ns ${ns} apply failed: ${(e as Error).message}`);
    }
  }

  private applyUserProfileConfig(cfg: ParsedConfig) {
    const p = readUserProfile(cfg);
    const a = this.account;
    const newer = p.updatedAtSeconds > a.profileUpdatedAt || !a.displayName;
    if (!newer) return;
    if (p.name) a.displayName = p.name;
    if (p.avatarUrl && p.avatarKey) {
      if (!a.avatar || a.avatar.url !== p.avatarUrl) {
        a.avatar = { url: p.avatarUrl, key: p.avatarKey, state: 'pending' };
        void this.downloadAvatar('me');
      }
    } else if (p.updatedAtSeconds > a.profileUpdatedAt && a.avatar && !p.avatarUrl) {
      a.avatar = undefined;
    }
    a.profileUpdatedAt = Math.max(a.profileUpdatedAt, p.updatedAtSeconds);
    this.markDirty('account');
    this.log('info', `profile restored from synced config (name: ${p.name ? 'yes' : 'no'}, avatar: ${p.avatarUrl ? 'yes' : 'no'})`);
  }

  private applyContactsConfig(cfg: ParsedConfig) {
    const contacts = readContacts(cfg);
    for (const k of contacts) {
      if (k.sessionId === this.sessionId || !isSessionId(k.sessionId)) continue;
      const c = this.getOrCreateConvo(k.sessionId);
      if (k.profileUpdatedSeconds >= c.profileUpdatedAt || !c.name) {
        if (k.name) c.name = k.name;
        if (k.avatarUrl && k.avatarKey && (!c.avatar || c.avatar.url !== k.avatarUrl)) {
          c.avatar = { url: k.avatarUrl, key: k.avatarKey, state: 'pending' };
          void this.downloadAvatar(k.sessionId);
        }
        c.profileUpdatedAt = Math.max(c.profileUpdatedAt, k.profileUpdatedSeconds);
      }
      c.nickname = k.nickname || undefined;
      if (k.approved) c.approved = true;
      if (k.approvedMe) c.approvedMe = true;
      const prev = this.configs.contacts[k.sessionId];
      const exp = `${k.expirationMode}:${k.expirationSeconds}`;
      if (!prev || prev.blocked !== k.blocked) c.blocked = k.blocked;
      if (!prev || prev.priority !== k.priority) {
        c.priority = Math.max(0, k.priority);
        c.hidden = k.priority < 0 && !(this.messages.get(c.id)?.length);
      }
      if (!prev || prev.exp !== exp) {
        c.expirationMode = k.expirationMode;
        c.expirationSeconds = k.expirationSeconds;
      }
      this.configs.contacts[k.sessionId] = { blocked: k.blocked, priority: k.priority, exp };
      if (k.createdSeconds && c.lastActivity === c.createdAt) {
        c.createdAt = k.createdSeconds * 1000;
        c.lastActivity = Math.min(c.lastActivity, c.createdAt);
      }
    }
    this.markDirty('convos');
    this.log('info', `contacts restored from synced config: ${contacts.length}`);
  }

  private applyConvoInfoConfig(cfg: ParsedConfig) {
    const oneToOne = btDict(cfg.data.get('1'));
    if (!oneToOne) return;
    for (const [rawKey, v] of oneToOne) {
      if (rawKey.length !== 33) continue;
      let hex = '';
      for (let i = 0; i < 33; i++) hex += rawKey.charCodeAt(i).toString(16).padStart(2, '0');
      const info = btDict(v);
      if (!info) continue;
      const c = this.convos.get(hex);
      if (!c) continue;
      const r = btInt(info.get('r'));
      if (r > c.lastReadTs) {
        c.lastReadTs = r;
        this.recomputeUnread(c);
      }
    }
    this.markDirty('convos');
  }

  private applyUserGroupsConfig(cfg: ParsedConfig) {
    const communities = btDict(cfg.data.get('o'));
    let nComm = 0;
    if (communities) for (const v of communities.values()) nComm += btDict(btDict(v)?.get('R'))?.size ?? 0;
    this.groups.restoreFromUserGroups(readUserGroups(cfg.data));
    this.configs.pendingGroups = 0;
    this.configs.pendingCommunities = nComm;
    this.markDirty('configs');
  }

  /** @internal */
  recomputeUnread(c: Conversation) {
    const msgs = this.messages.get(c.id) ?? [];
    c.unread = msgs.filter(m => !m.outgoing && !m.deleted && m.sentAt > c.lastReadTs && m.kind === 'visible').length;
  }

  // ===================================================================== incoming messages

  private async handleSwarmMessage(m: RetrievedMessage) {
    if (this.seen.has(m.hash)) return;
    this.seen.set(m.hash, m.expiration ?? Date.now() + TTL.CONTENT);
    let data: Uint8Array;
    try {
      data = fromBase64(m.data);
    } catch {
      return;
    }
    if (isNewerFormat(data)) {
      this.log('info', 'received a message in a newer format than this client supports');
      return;
    }
    let d: Decoded1o1;
    try {
      d = decode1o1(data, this.id);
    } catch (e) {
      this.log('debug', `could not decode message: ${(e as Error).message}`);
      return;
    }
    try {
      await this.handleContent(d, m);
    } catch (e) {
      this.log('warn', `failed to handle message: ${(e as Error).message}`);
    }
  }

  private async handleContent(d: Decoded1o1, m: RetrievedMessage) {
    const { content } = d;
    const sender = d.senderSessionId;
    const sentAt = d.envelopeTimestamp;
    const sig = num(content.sigTimestamp);
    if (sig && sentAt && sig !== sentAt) {
      this.log('warn', 'dropping message: envelope/content timestamps differ');
      return;
    }
    const fromUs = sender === this.sessionId;
    if (!fromUs && this.convos.get(sender)?.blocked) return;

    if (content.dataMessage) return this.handleDataMessage(d, m, content.dataMessage as SessionProtos.DataMessage);
    if (content.receiptMessage) return this.handleReceipt(sender, content.receiptMessage);
    if (content.typingMessage) return this.handleTyping(sender, sentAt, content.typingMessage);
    if (content.unsendRequest) return this.handleUnsend(sender, content.unsendRequest);
    if (content.messageRequestResponse) {
      if (fromUs) return;
      const c = this.getOrCreateConvo(sender);
      const firstTime = !c.approvedMe;
      c.approvedMe = true;
      this.applyIncomingProfile(sender, content.messageRequestResponse.profile, content.messageRequestResponse.profileKey);
      this.touchConvo(c);
      if (firstTime && c.approved) this.addSystemMessage(sender, sender, sentAt, 'request-accepted', m.hash);
      return;
    }
    if (content.dataExtractionNotification) {
      if (fromUs) return;
      const t = content.dataExtractionNotification.type;
      this.addSystemMessage(sender, sender, sentAt, t === SessionProtos.DataExtractionNotification.Type.SCREENSHOT ? 'screenshot' : 'media-saved', m.hash);
      return;
    }
    if (content.callMessage) {
      const t = content.callMessage.type;
      if (!fromUs && (t === SessionProtos.CallMessage.Type.PRE_OFFER || t === SessionProtos.CallMessage.Type.OFFER)) {
        const uuidStr = content.callMessage.uuid;
        const msgs = this.messages.get(sender) ?? [];
        if (!msgs.some(x => x.kind === 'call' && x.body === uuidStr)) {
          this.addSystemMessage(sender, sender, sentAt, 'call', m.hash, uuidStr);
        }
      }
      return;
    }
    if (!fromUs && hasUnknownContentType(d.contentBytes)) {
      this.addSystemMessage(sender, sender, sentAt, 'unsupported', m.hash);
    }
  }

  /** @internal */
  addSystemMessage(
    convoId: string,
    author: string,
    sentAt: number,
    kind: Message['kind'],
    hash?: string,
    body?: string,
    invite?: { name: string; url?: string },
    expiration?: { mode: ExpirationMode; seconds: number }
  ) {
    if (this.findMessage(convoId, author, sentAt)) return;
    const c = this.getOrCreateConvo(convoId);
    this.insertMessage({
      id: uuid(),
      convoId,
      author,
      outgoing: author === this.sessionId,
      sentAt,
      receivedAt: Date.now(),
      kind,
      body,
      attachments: [],
      hash,
      invite,
      expirationMode: expiration?.mode,
      expirationSeconds: expiration?.seconds,
    });
    c.lastActivity = Math.max(c.lastActivity, sentAt);
    this.touchConvo(c);
  }

  private async handleDataMessage(d: Decoded1o1, m: RetrievedMessage, dm: SessionProtos.DataMessage) {
    const sender = d.senderSessionId;
    const sentAt = d.envelopeTimestamp;
    const fromUs = sender === this.sessionId;
    const syncTarget = dm.syncTarget || '';
    if (syncTarget && !fromUs) return; // sync messages can only come from our own devices

    if (dm.groupUpdateMessage) {
      // invites and promotions to 03 groups arrive as 1o1 messages
      if (!fromUs) await this.groups.handleDirectGroupUpdate(sender, sentAt, dm.groupUpdateMessage, dm, m.hash);
      return;
    }
    const convoId = fromUs ? syncTarget : sender;
    if (!convoId || !isSessionId(convoId)) {
      if (convoId) this.log('info', `ignoring 1o1 message for conversation type ${convoId.slice(0, 2)}`);
      return;
    }
    await this.ingestDataMessage({ convoId, sender, sentAt, hash: m.hash, content: d.content, dm, isGroup: false, retrieveExpiration: m.expiration });
  }

  /**
   * Shared handling of a DataMessage for 1o1 conversations (incl. synced messages from our other
   * devices) and groups: profiles, disappearing timer updates, reactions, visible messages.
   * @internal
   */
  async ingestDataMessage(ctx: {
    convoId: string;
    sender: string;
    sentAt: number;
    hash: string;
    content: SessionProtos.Content;
    dm: SessionProtos.DataMessage;
    isGroup: boolean;
    retrieveExpiration?: number;
  }) {
    const { convoId, sender, sentAt, dm, content, isGroup } = ctx;
    const fromUs = sender === this.sessionId;
    if (!fromUs && this.convos.get(sender)?.blocked && !isGroup) return;
    if (!fromUs) this.applyIncomingProfile(sender, dm.profile, dm.profileKey);
    let exp = expirationFromContent(content);
    // groups only support "disappear after send"
    if (isGroup && exp.mode === 'deleteAfterRead') exp = { mode: 'deleteAfterSend', seconds: exp.seconds };
    const c = this.getOrCreateConvo(convoId);
    if (isGroup) c.type = 'group';

    if ((dm.flags ?? 0) & SessionProtos.DataMessage.Flags.EXPIRATION_TIMER_UPDATE) {
      if (this.findMessage(convoId, sender, sentAt)) return;
      if (!isGroup) {
        // in groups the timer lives in the group info config (set by admins)
        c.expirationMode = exp.mode;
        c.expirationSeconds = exp.seconds;
        this.touchConvo(c);
      }
      this.insertMessage({
        id: uuid(),
        convoId,
        author: sender,
        outgoing: fromUs,
        sentAt,
        receivedAt: Date.now(),
        kind: 'expiration-update',
        attachments: [],
        expirationMode: exp.mode,
        expirationSeconds: exp.seconds,
        hash: ctx.hash,
      });
      return;
    }

    if (dm.reaction) {
      this.applyReaction(convoId, sender, dm.reaction);
      return;
    }

    const hasVisible = !!dm.body || (dm.attachments?.length ?? 0) > 0 || !!dm.quote || !!dm.openGroupInvitation;
    if (!hasVisible) return;

    const existing = this.findMessage(convoId, sender, sentAt);
    if (existing) {
      if (!existing.hash) existing.hash = ctx.hash;
      return;
    }
    const attachments: Array<Attachment> = (dm.attachments ?? []).slice(0, 32).map(p => ({
      id: uuid(),
      contentType: (p.contentType || 'application/octet-stream').toLowerCase(),
      fileName: p.fileName || undefined,
      size: p.size ?? 0,
      width: p.width || undefined,
      height: p.height || undefined,
      flags: p.flags || undefined,
      caption: p.caption || undefined,
      url: p.url || undefined,
      key: p.key?.length ? p.key.slice() : undefined,
      digest: p.digest?.length ? p.digest.slice() : undefined,
      state: 'pending',
    }));
    const msg: Message = {
      id: uuid(),
      convoId,
      author: sender,
      outgoing: fromUs,
      sentAt,
      receivedAt: Date.now(),
      kind: dm.openGroupInvitation && !dm.body && !attachments.length ? 'community-invite' : 'visible',
      body: dm.body || undefined,
      attachments,
      quote: dm.quote ? { id: num(dm.quote.id), author: dm.quote.author } : undefined,
      status: fromUs ? 'sent' : undefined,
      hash: ctx.hash,
      expirationMode: exp.mode !== 'off' ? exp.mode : undefined,
      expirationSeconds: exp.mode !== 'off' ? exp.seconds : undefined,
    };
    if (dm.openGroupInvitation) msg.invite = { name: dm.openGroupInvitation.name, url: dm.openGroupInvitation.url };
    if (exp.mode === 'deleteAfterSend') msg.expiresAt = sentAt + exp.seconds * 1000;
    if (exp.mode === 'deleteAfterRead' && fromUs) msg.expiresAt = sentAt + exp.seconds * 1000;
    if (msg.expiresAt && msg.expiresAt <= this.net.now()) return; // already expired
    if (ctx.retrieveExpiration && !msg.expiresAt && exp.mode === 'deleteAfterRead') {
      // the swarm copy only expires earlier than its normal TTL if one of our devices already read
      // it and shortened its expiry (see markRead); then the countdown has started
      if (ctx.retrieveExpiration < sentAt + TTL.CONTENT - 60_000) msg.expiresAt = ctx.retrieveExpiration;
    }

    if (fromUs && !isGroup) c.approved = true; // we sent a message from another device
    c.hidden = false;
    c.lastActivity = Math.max(c.lastActivity, sentAt);
    this.insertMessage(msg);
    if (!fromUs) {
      if (sentAt > c.lastReadTs) c.unread++;
      this.maybeNotify(c, msg);
    }
    this.touchConvo(c);
    if (this.shouldAutoDownload(c, msg)) for (const a of attachments) void this.downloadAttachment(msg.id, a.id);
  }

  /** @internal UnsendRequest received in a group */
  handleUnsendIn(convoId: string, sender: string, u: SessionProtos.IUnsendRequest) {
    if ((u.author ?? '') !== sender) return;
    const m = this.findMessage(convoId, sender, num(u.timestamp));
    if (m) {
      this.markDeleted(m);
      this.touchMessages(convoId);
    }
  }

  private shouldAutoDownload(c: Conversation, msg: Message) {
    if (msg.outgoing) return true;
    return c.approved && this.settings.autoDownloadFromContacts;
  }

  private maybeNotify(c: Conversation, msg: Message) {
    if (this.restoring || !this.settings.notifications || !this.hooks.notify) return;
    if (this.hooks.isVisible?.() && this.openConvo === c.id) return;
    const level = this.settings.notificationContent;
    const title = level === 'none' ? 'Session' : this.displayName(c.id);
    const body = level === 'message' ? msg.body || (msg.attachments.length ? 'Attachment' : 'New message') : 'You have a new message';
    this.hooks.notify({ title, body, convoId: c.id });
  }

  /** set by the UI: the conversation currently on screen */
  openConvo: string | null = null;

  private applyReaction(convoId: string, reactor: string, r: SessionProtos.DataMessage.IReaction) {
    const target = this.findMessage(convoId, r.author ?? '', num(r.id));
    if (!target || !r.emoji) return;
    const reactions = target.reactions ?? {};
    const list = new Set(reactions[r.emoji] ?? []);
    if (r.action === SessionProtos.DataMessage.Reaction.Action.REMOVE) list.delete(reactor);
    else list.add(reactor);
    if (list.size) reactions[r.emoji] = [...list];
    else delete reactions[r.emoji];
    target.reactions = reactions;
    this.touchMessages(convoId);
  }

  private handleReceipt(sender: string, r: SessionProtos.IReceiptMessage) {
    if (r.type !== SessionProtos.ReceiptMessage.Type.READ) return;
    const msgs = this.messages.get(sender);
    if (!msgs) return;
    const ts = new Set((r.timestamp ?? []).map(t => num(t)));
    let changed = false;
    for (const m of msgs) {
      if (m.outgoing && ts.has(m.sentAt) && m.status !== 'read') {
        m.status = 'read';
        changed = true;
      }
    }
    if (changed) this.touchMessages(sender);
  }

  private handleTyping(sender: string, sentAt: number, t: SessionProtos.ITypingMessage) {
    if (sender === this.sessionId || !this.settings.typingIndicators) return;
    if (num(t.timestamp) && num(t.timestamp) !== sentAt) return;
    if (this.net.now() - sentAt > 30000) return;
    if (t.action === SessionProtos.TypingMessage.Action.STARTED) this.typing.set(sender, Date.now() + 15000);
    else this.typing.delete(sender);
  }

  private handleUnsend(sender: string, u: SessionProtos.IUnsendRequest) {
    const author = u.author ?? '';
    if (author !== sender) return; // only the author can delete their message
    const ts = num(u.timestamp);
    for (const [convoId, msgs] of this.messages) {
      const m = msgs.find(x => x.author === author && x.sentAt === ts);
      if (m) {
        this.markDeleted(m);
        this.touchMessages(convoId);
        return;
      }
    }
  }

  /** @internal */
  markDeleted(m: Message) {
    m.deleted = true;
    m.body = undefined;
    for (const a of m.attachments) void this.vault.delete(`att:${a.id}`).catch(() => undefined);
    m.attachments = [];
    m.reactions = undefined;
    m.quote = undefined;
  }

  // ===================================================================== attachments

  downloadAttachment(messageId: string, attachmentId: string): Promise<void> {
    const key = `att-dl:${attachmentId}`;
    const existing = this.downloads.get(key);
    if (existing) return existing;
    const p = (async () => {
      const msg = this.findMessageById(messageId);
      const att = msg?.attachments.find(a => a.id === attachmentId);
      if (!msg || !att || att.local || !att.url || !att.key) return;
      att.state = 'downloading';
      att.error = undefined;
      this.emit();
      try {
        const enc = await downloadFromFileServer(this.net, att.url);
        const parsed = parseFileUrl(att.url);
        let data: Uint8Array;
        if (att.key.length === 32 || parsed?.deterministic) {
          data = attachmentDecrypt(enc, att.key);
        } else {
          data = await legacyDecryptAttachment(enc, att.key, att.digest ?? null);
        }
        data = unpadToSize(data, att.size || null);
        await this.vault.putBytes(`att:${att.id}`, data);
        att.local = true;
        att.state = 'ready';
        if (!att.size) att.size = data.length;
      } catch (e) {
        att.state = e instanceof FileNotFoundError ? 'expired' : 'failed';
        att.error = (e as Error).message;
        this.log('warn', `attachment download failed: ${att.error}`);
      }
      this.touchMessages(msg.convoId);
      this.emit();
    })().finally(() => this.downloads.delete(key));
    this.downloads.set(key, p);
    return p;
  }

  async getAttachmentBytes(attachmentId: string): Promise<Uint8Array | undefined> {
    return this.vault.getBytes(`att:${attachmentId}`);
  }

  /** Tell the sender we saved their media (like the official apps do on "Save"). */
  notifyMediaSaved(messageId: string) {
    const msg = this.findMessageById(messageId);
    if (!msg || msg.outgoing || msg.convoId === this.sessionId) return;
    const sentAt = this.net.now();
    void this.storeTo(msg.convoId, encodeFor1o1(M.dataExtractionNotification(sentAt, msg.sentAt), this.id, sentAt, msg.convoId), TTL.CONTENT).catch(() => undefined);
  }

  // ===================================================================== sending

  /** @internal */
  async storeTo(destination: string, data: Uint8Array, ttl: number): Promise<string | undefined> {
    const { results } = await this.net.swarmBatch(destination, () => [storeRequest(destination, data, ttl, this.net.now())]);
    const r = results[0];
    if (r.code !== 200) throw new Error(`store failed (${r.code})`);
    return typeof r.body.hash === 'string' ? r.body.hash : undefined;
  }

  private ttlFor(mode: ExpirationMode, seconds: number) {
    // storage servers reject TTLs below 10s; the local copy still disappears exactly on time
    return mode === 'deleteAfterSend' && seconds ? Math.max(10_000, Math.min(seconds * 1000, TTL.CONTENT)) : TTL.CONTENT;
  }

  /** @internal */
  async networkNow(): Promise<number> {
    try {
      await this.net.syncTime();
    } catch {
      /* fall back to local clock */
    }
    return this.net.now();
  }

  /** Starts (or re-opens) a 1o1 conversation with an Account ID. */
  startConversation(sessionId: string): Conversation {
    const id = sessionId.trim().toLowerCase();
    if (!isSessionId(id)) throw new Error('Invalid Account ID');
    const c = this.getOrCreateConvo(id);
    c.hidden = false;
    if (!c.approved) {
      // starting a conversation ourselves counts as approving it (unless it's a pending request)
      const hasIncoming = (this.messages.get(id) ?? []).some(m => !m.outgoing);
      if (!hasIncoming) c.approved = true;
    }
    c.lastActivity = Date.now();
    this.touchConvo(c);
    this.emit();
    return c;
  }

  async sendMessage(convoId: string, opts: { body?: string; files?: Array<OutgoingFile>; quote?: { id: number; author: string } | null }): Promise<Message> {
    const body = (opts.body ?? '').trim();
    const files = opts.files ?? [];
    if (!body && !files.length) throw new Error('Nothing to send');
    if (body.length > 2000) throw new Error('Messages are limited to 2000 characters');
    const c = this.getOrCreateConvo(convoId);
    if (c.blocked) throw new Error('Unblock this contact to send a message');
    if (isGroupId(convoId)) {
      const g = this.groups.get(convoId);
      if (!g) throw new Error('Unknown group');
      if (g.kicked || g.destroyed) throw new Error('You can no longer send messages to this group');
      if (g.invitePending) throw new Error('Accept the group invite first');
    }
    const sentAt = await this.networkNow();
    const msg: Message = {
      id: uuid(),
      convoId,
      author: this.sessionId,
      outgoing: true,
      sentAt,
      receivedAt: Date.now(),
      kind: 'visible',
      body: body || undefined,
      attachments: [],
      quote: opts.quote ?? undefined,
      status: 'sending',
      expirationMode: c.expirationMode !== 'off' ? c.expirationMode : undefined,
      expirationSeconds: c.expirationMode !== 'off' ? c.expirationSeconds : undefined,
    };
    if (c.expirationMode !== 'off' && c.expirationSeconds) msg.expiresAt = sentAt + c.expirationSeconds * 1000;
    for (const f of files) {
      const a: Attachment = {
        id: uuid(),
        contentType: f.contentType,
        fileName: f.fileName,
        size: f.data.length,
        width: f.width,
        height: f.height,
        durationMs: f.durationMs,
        flags: f.voice ? 1 : undefined,
        state: 'uploading',
        local: true,
      };
      await this.vault.putBytes(`att:${a.id}`, f.data);
      msg.attachments.push(a);
    }
    const wasRequest = !c.approved;
    c.approved = true;
    c.hidden = false;
    c.lastActivity = sentAt;
    c.lastReadTs = Math.max(c.lastReadTs, sentAt);
    c.unread = 0;
    this.insertMessage(msg);
    this.touchConvo(c);
    this.emit();
    void this.dispatch(msg, wasRequest);
    return msg;
  }

  async resend(messageId: string) {
    const msg = this.findMessageById(messageId);
    if (!msg || !msg.outgoing || msg.status !== 'failed') return;
    msg.status = 'sending';
    msg.error = undefined;
    this.emit();
    await this.dispatch(msg, false);
  }

  private async uploadAttachments(msg: Message): Promise<Array<M.OutgoingPointer>> {
    const pointers: Array<M.OutgoingPointer> = [];
    for (const a of msg.attachments) {
      if (!a.url || !a.key) {
        a.state = 'uploading';
        this.emit();
        const data = await this.vault.getBytes(`att:${a.id}`);
        if (!data) throw new Error('attachment data missing');
        const { encrypted, key } = attachmentEncrypt(this.id.seed, data, AttachmentDomain.ATTACHMENT);
        const up = await uploadToFileServer(this.net, encrypted);
        a.url = up.url;
        a.key = key;
        a.size = data.length;
      }
      a.state = 'ready';
      pointers.push({
        // the legacy numeric id; 0 for non numeric (current) file ids, like the official clients
        deprecatedId: /^\d{1,15}$/.test(a.url.split('/').pop()?.split('#')[0] ?? '') ? Number(a.url.split('/').pop()!.split('#')[0]) : 0,
        contentType: a.contentType,
        key: a.key,
        size: a.size,
        digest: a.digest ?? null,
        fileName: a.fileName,
        flags: a.flags,
        width: a.width,
        height: a.height,
        caption: a.caption,
        url: a.url,
      });
    }
    return pointers;
  }

  private async dispatch(msg: Message, wasRequest: boolean) {
    const c = this.convos.get(msg.convoId)!;
    const isNts = msg.convoId === this.sessionId;
    try {
      const pointers = await this.uploadAttachments(msg);
      this.touchMessages(msg.convoId);
      const expiration = { mode: msg.expirationMode ?? 'off', seconds: msg.expirationSeconds ?? 0 } as { mode: ExpirationMode; seconds: number };
      const ttl = this.ttlFor(expiration.mode, expiration.seconds);
      if (isGroupId(msg.convoId)) {
        const content = M.visibleMessage({
          sentAt: msg.sentAt,
          body: msg.body,
          attachments: pointers,
          quote: msg.quote,
          profile: this.outgoingProfile(),
          expiration,
        });
        msg.hash = await this.groups.sendContent(msg.convoId, content, msg.sentAt, ttl);
        msg.status = 'sent';
        this.touchMessages(msg.convoId);
        this.emit();
        return;
      }
      if (!isNts && (wasRequest || (!c.approvedMe && (this.messages.get(c.id) ?? []).some(m => !m.outgoing)))) {
        await this.sendRequestResponse(c, msg.sentAt - 100).catch(e => this.log('warn', `request response failed: ${e.message}`));
      }
      const syncContent = M.visibleMessage({
        sentAt: msg.sentAt,
        body: msg.body,
        attachments: pointers,
        quote: msg.quote,
        profile: null,
        syncTarget: msg.convoId,
        expiration,
      });
      if (!isNts) {
        const content = M.visibleMessage({
          sentAt: msg.sentAt,
          body: msg.body,
          attachments: pointers,
          quote: msg.quote,
          profile: this.outgoingProfile(),
          expiration,
        });
        await this.storeTo(msg.convoId, encodeFor1o1(content, this.id, msg.sentAt, msg.convoId), ttl);
        msg.status = 'sent';
        this.touchMessages(msg.convoId);
        this.emit();
      }
      // sync copy for our other devices (and the only copy for Note to Self)
      try {
        const hash = await this.storeTo(this.sessionId, encodeFor1o1(syncContent, this.id, msg.sentAt, this.sessionId), ttl);
        if (hash) {
          msg.hash = hash;
          this.seen.set(hash, Date.now() + ttl);
        }
        if (isNts) msg.status = 'sent';
      } catch (e) {
        if (isNts) throw e;
        this.log('warn', `sync message failed: ${(e as Error).message}`);
      }
    } catch (e) {
      msg.status = 'failed';
      msg.error = (e as Error).message;
      for (const a of msg.attachments) if (a.state === 'uploading') a.state = 'failed';
    }
    this.touchMessages(msg.convoId);
    this.emit();
  }

  private async sendRequestResponse(c: Conversation, sentAt: number) {
    const content = M.messageRequestResponse(sentAt, this.outgoingProfile());
    await this.storeTo(c.id, encodeFor1o1(content, this.id, sentAt, c.id), TTL.CONTENT);
  }

  /** Accept a message request (sends a MessageRequestResponse like the official apps). */
  async acceptRequest(convoId: string) {
    if (isGroupId(convoId)) {
      await this.groups.acceptInvite(convoId);
      return;
    }
    const c = this.getOrCreateConvo(convoId);
    c.approved = true;
    c.hidden = false;
    this.touchConvo(c);
    this.emit();
    for (const m of this.messages.get(convoId) ?? []) for (const a of m.attachments) if (!a.local) void this.downloadAttachment(m.id, a.id);
    const sentAt = await this.networkNow();
    await this.sendRequestResponse(c, sentAt);
  }

  declineRequest(convoId: string, block = false) {
    const c = this.convos.get(convoId);
    if (!c) return;
    if (isGroupId(convoId)) {
      const inviter = this.groups.get(convoId)?.invitedBy;
      void this.groups.leaveGroup(convoId);
      if (block && inviter) this.setBlocked(inviter, true);
      return;
    }
    this.deleteConversation(convoId);
    if (block) this.setBlocked(convoId, true);
  }

  setBlocked(convoId: string, blocked: boolean) {
    const c = this.getOrCreateConvo(convoId);
    c.blocked = blocked;
    this.touchConvo(c);
    this.emit();
  }

  setNickname(convoId: string, nickname: string) {
    const c = this.getOrCreateConvo(convoId);
    c.nickname = nickname.trim().slice(0, 100) || undefined;
    this.touchConvo(c);
    this.emit();
  }

  setPinned(convoId: string, pinned: boolean) {
    const c = this.getOrCreateConvo(convoId);
    c.priority = pinned ? 1 : 0;
    this.touchConvo(c);
    this.emit();
  }

  deleteConversation(convoId: string) {
    const c = this.convos.get(convoId);
    if (!c) return;
    for (const m of this.messages.get(convoId) ?? []) for (const a of m.attachments) void this.vault.delete(`att:${a.id}`).catch(() => undefined);
    this.messages.set(convoId, []);
    this.touchMessages(convoId);
    c.hidden = convoId !== this.sessionId;
    c.unread = 0;
    if (!c.approved) c.approved = false;
    this.touchConvo(c);
    this.emit();
  }

  deleteForMe(messageId: string) {
    const msg = this.findMessageById(messageId);
    if (!msg) return;
    for (const a of msg.attachments) void this.vault.delete(`att:${a.id}`).catch(() => undefined);
    const list = (this.messages.get(msg.convoId) ?? []).filter(m => m.id !== messageId);
    this.messages.set(msg.convoId, list);
    this.touchMessages(msg.convoId);
    this.emit();
  }

  /** Deletes one of our messages for everyone (UnsendRequest), and our swarm copy. */
  canDeleteForEveryone(messageId: string): boolean {
    const msg = this.findMessageById(messageId);
    if (!msg || msg.deleted || msg.kind !== 'visible') return false;
    if (isGroupId(msg.convoId)) return this.groups.canDeleteForEveryone(msg);
    return msg.outgoing;
  }

  async deleteForEveryone(messageId: string) {
    const msg = this.findMessageById(messageId);
    if (msg && isGroupId(msg.convoId)) {
      await this.groups.deleteForEveryone(msg);
      return;
    }
    if (!msg || !msg.outgoing) throw new Error('You can only delete your own messages for everyone');
    const sentAt = await this.networkNow();
    const content = M.unsendRequest(sentAt, { timestamp: msg.sentAt, author: this.sessionId });
    if (msg.convoId !== this.sessionId) await this.storeTo(msg.convoId, encodeFor1o1(content, this.id, sentAt, msg.convoId), TTL.CONTENT);
    await this.storeTo(this.sessionId, encodeFor1o1(content, this.id, sentAt, this.sessionId), TTL.CONTENT).catch(() => undefined);
    if (msg.hash) {
      await this.net
        .swarmBatch(this.sessionId, () => [deleteHashesRequest(this.id, [msg.hash!])])
        .catch(e => this.log('warn', `swarm delete failed: ${e.message}`));
    }
    this.markDeleted(msg);
    this.touchMessages(msg.convoId);
    this.emit();
  }

  async react(messageId: string, emoji: string) {
    const msg = this.findMessageById(messageId);
    if (!msg) return;
    const mine = (msg.reactions?.[emoji] ?? []).includes(this.sessionId);
    const sentAt = await this.networkNow();
    const reaction = { id: msg.sentAt, author: msg.author, emoji, remove: mine };
    this.applyReaction(msg.convoId, this.sessionId, {
      id: reaction.id,
      author: reaction.author,
      emoji,
      action: mine ? SessionProtos.DataMessage.Reaction.Action.REMOVE : SessionProtos.DataMessage.Reaction.Action.REACT,
    });
    this.emit();
    const expiration = { mode: 'off' as ExpirationMode, seconds: 0 };
    if (isGroupId(msg.convoId)) {
      const content = M.visibleMessage({ sentAt, reaction, profile: this.outgoingProfile(), expiration });
      await this.groups.sendContent(msg.convoId, content, sentAt, TTL.CONTENT);
      return;
    }
    if (msg.convoId !== this.sessionId) {
      const content = M.visibleMessage({ sentAt, reaction, profile: this.outgoingProfile(), expiration });
      await this.storeTo(msg.convoId, encodeFor1o1(content, this.id, sentAt, msg.convoId), TTL.CONTENT);
    }
    const sync = M.visibleMessage({ sentAt, reaction, profile: null, syncTarget: msg.convoId, expiration });
    await this.storeTo(this.sessionId, encodeFor1o1(sync, this.id, sentAt, this.sessionId), TTL.CONTENT).catch(() => undefined);
  }

  /** Which disappearing modes a conversation supports (same rules as session-desktop). */
  expirationModes(convoId: string): Array<ExpirationMode> {
    if (isGroupId(convoId) || convoId === this.sessionId) return ['off', 'deleteAfterSend'];
    return ['off', 'deleteAfterRead', 'deleteAfterSend'];
  }

  canChangeExpiration(convoId: string): boolean {
    return !isGroupId(convoId) || this.groups.isAdmin(convoId);
  }

  async setExpiration(convoId: string, mode: ExpirationMode, seconds: number) {
    if (!this.expirationModes(convoId).includes(mode)) throw new Error('This conversation does not support that disappearing mode');
    if (isGroupId(convoId)) {
      await this.groups.setGroupExpiration(convoId, mode === 'off' ? 0 : seconds);
      return;
    }
    const c = this.getOrCreateConvo(convoId);
    const sentAt = await this.networkNow();
    c.expirationMode = mode;
    c.expirationSeconds = mode === 'off' ? 0 : seconds;
    this.touchConvo(c);
    this.insertMessage({
      id: uuid(),
      convoId,
      author: this.sessionId,
      outgoing: true,
      sentAt,
      receivedAt: Date.now(),
      kind: 'expiration-update',
      attachments: [],
      expirationMode: mode,
      expirationSeconds: c.expirationSeconds,
    });
    this.emit();
    if (convoId !== this.sessionId) {
      const content = M.expirationTimerUpdate({ sentAt, mode, seconds: c.expirationSeconds });
      await this.storeTo(convoId, encodeFor1o1(content, this.id, sentAt, convoId), TTL.CONTENT);
    }
    const sync = M.expirationTimerUpdate({ sentAt, mode, seconds: c.expirationSeconds, syncTarget: convoId });
    await this.storeTo(this.sessionId, encodeFor1o1(sync, this.id, sentAt, this.sessionId), TTL.CONTENT).catch(() => undefined);
  }

  /** Forward a message (text and media) to other conversations, re-encrypting media as ours. */
  async forward(messageId: string, targets: Array<string>) {
    const msg = this.findMessageById(messageId);
    if (!msg) throw new Error('message not found');
    for (const a of msg.attachments) if (!a.local) await this.downloadAttachment(msg.id, a.id);
    const files: Array<OutgoingFile> = [];
    for (const a of msg.attachments) {
      const data = await this.getAttachmentBytes(a.id);
      if (!data) throw new Error(`could not load "${a.fileName ?? 'attachment'}" to forward it`);
      files.push({ data, contentType: a.contentType, fileName: a.fileName, width: a.width, height: a.height, durationMs: a.durationMs, voice: a.flags === 1 });
    }
    for (const t of targets) {
      if (!isGroupId(t)) this.startConversation(t);
      await this.sendMessage(t, { body: msg.body, files });
    }
  }

  markRead(convoId: string) {
    const c = this.convos.get(convoId);
    if (!c) return;
    const msgs = this.messages.get(convoId) ?? [];
    const now = this.net.now();
    const toReceipt: Array<number> = [];
    const shorten: Array<{ hash: string; expiresAt: number }> = [];
    let latest = c.lastReadTs;
    let changed = false;
    for (const m of msgs) {
      if (m.outgoing || m.deleted) continue;
      if (m.sentAt > c.lastReadTs) {
        if (m.kind === 'visible') toReceipt.push(m.sentAt);
        latest = Math.max(latest, m.sentAt);
      }
      if (m.expirationMode === 'deleteAfterRead' && m.expirationSeconds && !m.expiresAt) {
        m.expiresAt = now + m.expirationSeconds * 1000;
        if (m.hash && !isGroupId(convoId)) shorten.push({ hash: m.hash, expiresAt: m.expiresAt });
        changed = true;
      }
    }
    if (latest !== c.lastReadTs || c.unread) {
      c.lastReadTs = latest;
      c.unread = 0;
      this.touchConvo(c);
      changed = true;
    }
    if (changed) {
      this.touchMessages(convoId);
      this.emit();
    }
    if (shorten.length) {
      // like the official clients: once read, "disappear after read" messages are also removed from the swarm on time
      const expiry = Math.min(...shorten.map(x => x.expiresAt));
      void this.net
        .swarmBatch(this.sessionId, () => [expireRequest(this.id, shorten.map(x => x.hash), expiry, 'shorten')])
        .catch(e => this.log('warn', `swarm expiry update failed: ${e.message}`));
    }
        if (toReceipt.length && this.settings.readReceipts && c.approved && convoId !== this.sessionId && !isGroupId(convoId) && !this.restoring) {
      void (async () => {
        const sentAt = await this.networkNow();
        await this.storeTo(convoId, encodeFor1o1(M.readReceipt(sentAt, toReceipt), this.id, sentAt, convoId), TTL.CONTENT);
      })().catch(e => this.log('warn', `read receipt failed: ${e.message}`));
    }
  }

  /** Called by the composer on input; throttled typing indicators (only if enabled). */
  userTyping(convoId: string, typing: boolean) {
    if (!this.settings.typingIndicators || convoId === this.sessionId || isGroupId(convoId)) return;
    const c = this.convos.get(convoId);
    if (!c?.approved) return;
    const last = this.lastTypingSent.get(convoId) ?? 0;
    if (typing && Date.now() - last < 5000) return;
    if (!typing && !last) return;
    this.lastTypingSent.set(convoId, typing ? Date.now() : 0);
    void (async () => {
      const sentAt = await this.networkNow();
      await this.storeTo(convoId, encodeFor1o1(M.typingMessage(sentAt, typing), this.id, sentAt, convoId), TTL.TYPING);
    })().catch(() => undefined);
  }

  isTyping(convoId: string) {
    const t = this.typing.get(convoId);
    return !!t && t > Date.now();
  }

  setDraft(convoId: string, draft: string) {
    const c = this.convos.get(convoId);
    if (!c || c.draft === draft) return;
    c.draft = draft || undefined;
    this.markDirty('convos');
  }

  private tick() {
    const now = this.net.now();
    let changed = false;
    for (const [convoId, msgs] of this.messages) {
      const keep = msgs.filter(m => !(m.expiresAt && m.expiresAt <= now));
      if (keep.length !== msgs.length) {
        for (const m of msgs) if (m.expiresAt && m.expiresAt <= now) for (const a of m.attachments) void this.vault.delete(`att:${a.id}`).catch(() => undefined);
        this.messages.set(convoId, keep);
        this.touchMessages(convoId);
        changed = true;
      }
    }
    for (const [k, t] of this.typing) {
      if (t <= Date.now()) {
        this.typing.delete(k);
        changed = true;
      }
    }
    if (changed) this.emit();
  }

  // ===================================================================== ONS

  /** Resolve an ONS name to an Account ID, requiring agreement of 3 service nodes. */
  async resolveOns(name: string): Promise<string> {
    const lower = name.trim().toLowerCase();
    if (!/^\w([\w-]*\w)?$/.test(lower)) throw new Error('Invalid ONS name');
    const s = sodium();
    const nameBytes = utf8(lower);
    const nameHash = s.crypto_generichash(32, nameBytes, null);
    const req = { method: 'oxend_request', params: { endpoint: 'ons_resolve', params: { type: 0, name_hash: toBase64(nameHash) } } };
    const results = await Promise.all(
      [0, 1, 2].map(async () => {
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const node = await this.net.randomSnode();
            const [r] = await this.net.batchOnce(node, [req]);
            if (r.code !== 200) throw new Error(`ons lookup failed (${r.code})`);
            const result = (r.body as { result?: { encrypted_value?: string; nonce?: string } }).result;
            if (!result?.encrypted_value) throw new Error('ONS name not found');
            if (!result.nonce) throw new Error('unsupported ONS record');
            const key = s.crypto_generichash(32, nameBytes, nameHash);
            const sid = s.crypto_aead_xchacha20poly1305_ietf_decrypt(null, fromHex(result.encrypted_value), null, fromHex(result.nonce), key);
            return toHex(sid);
          } catch (e) {
            if ((e as Error).message === 'ONS name not found' || attempt === 2) throw e;
          }
        }
        throw new Error('ONS lookup failed');
      })
    );
    if (!results.every(r => r === results[0]) || !isSessionId(results[0])) throw new Error('ONS lookup could not be verified');
    return results[0];
  }

  // ===================================================================== account

  async changePassword(current: string, next: string) {
    if (!(await this.vault.checkPassword(current))) throw new Error('Current password is incorrect');
    await this.vault.changePassword(next);
  }

  async checkPassword(password: string) {
    return this.vault.checkPassword(password);
  }

  /** Locks the client: persist, forget keys. The UI should reload to clear memory. */
  async lock() {
    await this.stop();
    this.vault.lock();
    this.id.seed.fill(0);
    this.id.edSk.fill(0);
    this.id.xSk.fill(0);
  }
}
