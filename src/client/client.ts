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
import { bytesEqual, fromBase64, fromHex, randomBytes, toBase64, toHex, utf8 } from '../core/bytes';
import { btEncode } from '../core/bt';
import {
  USER_CONFIG_NAMESPACES,
  UserConfig,
  contactsErase,
  contactsGet,
  contactsGetAll,
  contactsSet,
  isErasedGroupStub,
  profileGet,
  profileSetName,
  profileSetNtsExpiry,
  profileSetNtsPriority,
  profileSetPic,
  profileSetReuploadPic,
  profileGetBlindedMsgReqs,
  profileSetBlindedMsgReqs,
  userGroupsErase,
  userGroupsGet,
  userGroupsGetAll,
  userGroupsMarkDestroyed,
  userGroupsMarkInvited,
  userGroupsMarkKicked,
  userGroupsOtherCounts,
  userGroupsSet,
  userGroupsCommunities,
  userGroupsEraseCommunity,
  userGroupsSetCommunity,
  utf8Truncate,
  volatileErase1o1,
  volatileEraseCommunity,
  volatileEraseGroup,
  volatileGetAll1o1,
  volatileGetAllCommunities,
  volatileGetAllGroups,
  volatileSet1o1,
  volatileSetCommunity,
  volatileSetGroup,
  type ConfigDump,
  type GroupSet,
  type UserConfigNs,
} from '../core/userConfigs';
import { Identity, identityFromSeed, isSessionId } from '../core/keys';
import { mnEncode } from '../core/mnemonic';
import { markdownToPlain } from '../core/markdown';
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
import {
  NS,
  TTL,
  checkSwarmDeletion,
  deleteBeforeRequest,
  deleteHashesRequest,
  expireRequest,
  maxSizeMap,
  retrieveRequest,
  storeOwnRequest,
  storeRequest,
  type RetrievedMessage,
} from '../core/net/swarmApi';
import type { Snode, Transport } from '../core/net/types';
import * as M from './messages';
import { GroupManager, type GroupState } from './groups';
import { CommunityFileGoneError, CommunityManager, type CommunitiesState, type CommunityProfiles } from './communities';
import { sniffMime } from './media';
import { isGroupId } from '../core/groups';
import { isBlindedId, isCommunityId } from '../core/sogs';
import {
  DEFAULT_RECENT_REACTIONS,
  DEFAULT_SETTINGS,
  type AccountRecord,
  type Attachment,
  type Avatar,
  type Conversation,
  type ExpirationMode,
  type Message,
  type NetStatus,
  type NotifySetting,
  type OutgoingFile,
  type Settings,
} from './types';

export type ClientHooks = {
  log?: NetLog;
  /** `account`: whose notification it is; `private`: it must not say more than it does (no names) */
  notify?: (n: { title: string; body: string; convoId: string; account: { id: string; name: string }; private?: boolean }) => void;
  isVisible?: () => boolean;
};

type PollState = {
  lastHashes: Record<string, string>;
  seen: Array<[string, number]>;
  /** messages sent before this (network time) stay deleted (duress "delete chats"); dropped once none can be left in any swarm */
  ignoreBefore?: number;
  /** when the chats were deleted, by the local clock: turned into network time once the clock offset is known */
  wipedAt?: number;
  /** the messages in our swarm still have to be deleted (duress "delete chats"): attempts left while nodes fail */
  deleteSwarm?: number;
};

/** The vault space holds no account (its password outlived the account it belonged to). */
export class NoAccountError extends Error {
  constructor() {
    super('No account in this vault');
  }
}
type ConfigState = {
  /** libsession ConfigBase state of the four user configs (session-desktop config dumps) */
  dumps?: Partial<Record<number, ConfigDump>>;
  /** newest storage timestamp of the merged config messages per namespace (session-desktop latestUser*EnvelopeTimestamp) */
  latestTs?: Record<number, number>;
  /** the configs in our swarm were fetched and merged at least once; nothing is pushed before that */
  synced?: boolean;
};

/** session-desktop ConfigTtlExtensionThrottle */
const CONFIG_TTL_EXTENSION_INTERVAL = 3600_000;

const POLL_ACTIVE_MS = 3000;
const POLL_BACKGROUND_MS = 15000;
const USER_NAMESPACES = [NS.Default, NS.UserProfile, NS.Contacts, NS.UserGroups, NS.ConvoInfoVolatile];

/** session-desktop PubKey.regexForPubkeys after an @: a mention of someone */
export const MENTION = /@((?:[01]5)?[0-9a-fA-F]{64})(?![0-9a-fA-F])/g;

/** session-desktop PubKey.shorten */
export function shortenId(id: string): string {
  return id.length <= 8 ? id : `(${id.slice(0, 4)}...${id.slice(-4)})`;
}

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
  readonly communities: CommunityManager;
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
  private configs: ConfigState = {};
  private userConfigs: Record<UserConfigNs, UserConfig>;
  private configSyncQueue = new Set<string>();
  private configSyncTimer: ReturnType<typeof setTimeout> | null = null;
  private pushTimer: ReturnType<typeof setTimeout> | null = null;
  private pushing: Promise<void> | null = null;
  private pushFailures = 0;
  private lastConfigTtlExtension = 0;
  /** storage hashes of config messages pushed from here (they say nothing about other devices) */
  private ownConfigHashes = new Set<string>();
  private dirty = new Set<string>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private flushing: Promise<void> | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  /** until start(): a client that is not started never touches the network on its own */
  private stopped = true;
  private pollNodeIdx = 0;
  private consecutiveFailures = 0;
  private downloads = new Map<string, Promise<void>>();
  private avatarRetries = new Map<string, number>();
  private lastTypingSent = new Map<string, number>();
  private pollingNow: Promise<void> | null = null;
  /** reactions to messages that have not arrived yet (in memory only, briefly) */
  private pendingReactions: Array<{ convoId: string; reactor: string; r: SessionProtos.DataMessage.IReaction; at: number }> = [];

  private constructor(
    readonly vault: Vault,
    transport: Transport,
    account: AccountRecord,
    private readonly hooks: ClientHooks
  ) {
    this.account = account;
    this.id = identityFromSeed(account.seed);
    this.net = new Network(transport, hooks.log);
    this.net.onChange = () => this.markDirty('net');
    this.groups = new GroupManager(this);
    this.communities = new CommunityManager(this);
    this.userConfigs = this.makeUserConfigs({});
  }

  private makeUserConfigs(dumps: Partial<Record<number, ConfigDump>>): Record<UserConfigNs, UserConfig> {
    const out = {} as Record<UserConfigNs, UserConfig>;
    for (const ns of USER_CONFIG_NAMESPACES) out[ns] = new UserConfig(this.id, ns, dumps[ns]);
    return out;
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
    if (!account) throw new NoAccountError();
    const c = new SessionClient(vault, transport, account, hooks);
    await c.loadState();
    return c;
  }

  private async loadState() {
    this.settings = { ...DEFAULT_SETTINGS, ...((await this.vault.getJSON<Settings>('settings')) ?? {}) };
    delete (this.settings as Partial<Record<string, unknown>>).autoDownloadFromContacts; // replaced by per-chat auto download
    const convos = (await this.vault.getJSON<Array<Conversation>>('convos')) ?? [];
    for (const c of convos) this.convos.set(c.id, c);
    await Promise.all(
      convos.map(async c => {
        const msgs = (await this.vault.getJSON<Array<Message>>(`msgs:${c.id}`)) ?? [];
        this.messages.set(c.id, msgs);
      })
    );
    // state written before message requests followed session-desktop exactly
    for (const c of this.convos.values()) {
      const msgs = this.messages.get(c.id) ?? [];
      if (c.active === undefined) c.active = msgs.length > 0 || isGroupId(c.id) || (c.approved && c.id !== this.sessionId);
      if (!c.approvedMe && isSessionId(c.id) && msgs.some(m => !m.outgoing && m.kind === 'visible')) c.approvedMe = true;
    }
    this.net.importState(await this.vault.getJSON<NetState>('net'));
    this.poll = (await this.vault.getJSON<PollState>('poll')) ?? { lastHashes: {}, seen: [] };
    const now = Date.now();
    this.seen = new Map(this.poll.seen.filter(([, exp]) => exp > now));
    const saved = (await this.vault.getJSON<ConfigState>('configs')) ?? {};
    this.configs = { dumps: saved.dumps, latestTs: saved.latestTs ?? {}, synced: !!saved.synced && !!saved.dumps };
    if (!saved.dumps) {
      // configs were only read before (or this is a new account): merge everything in our swarm from the start
      for (const k of Object.keys(this.poll.lastHashes)) if (/:[2-5]$/.test(k)) delete this.poll.lastHashes[k];
    }
    this.userConfigs = this.makeUserConfigs(this.configs.dumps ?? {});
    this.groups.load(await this.vault.getJSON<Array<GroupState>>('groups'));
    this.communities.load(await this.vault.getJSON<CommunitiesState>('communities'), await this.vault.getJSON<CommunityProfiles>('community-profiles'));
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
    this.communities.start();
    // (communities of the config that could not be joined last time are tried again)
    this.communities.applyUserGroups(userGroupsCommunities(this.userConfigs[5]), !!this.configs.synced);
    // changes not pushed before the last stop
    if (USER_CONFIG_NAMESPACES.some(ns => this.userConfigs[ns].needsPush())) this.schedulePush(3000);
    void this.maintainAvatar().catch(() => undefined);
  }

  async stop() {
    this.stopped = true;
    this.communities.stop();
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.pushTimer) clearTimeout(this.pushTimer);
    this.pushTimer = null;
    this.flushConfigSync();
    await this.pushing?.catch(() => undefined);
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
      const gone: Array<string> = [];
      for (const k of keys) {
        if (k === 'account') entries.push(['account', this.account]);
        else if (k === 'settings') entries.push(['settings', this.settings]);
        else if (k === 'convos') entries.push(['convos', [...this.convos.values()]]);
        else if (k === 'net') entries.push(['net', this.net.exportState()]);
        else if (k === 'poll') {
          this.poll.seen = [...this.seen.entries()];
          entries.push(['poll', this.poll]);
        } else if (k === 'configs') entries.push(['configs', this.exportConfigs()]);
        else if (k === 'groups') entries.push(['groups', this.groups.export()]);
        else if (k === 'communities') entries.push(['communities', this.communities.export()]);
        else if (k === 'community-profiles') entries.push(['community-profiles', this.communities.exportProfiles()]);
        else if (k.startsWith('msgs:')) {
          const id = k.slice(5);
          if (this.convos.has(id)) entries.push([k, this.messages.get(id) ?? []]);
          else gone.push(k);
        }
      }
      try {
        await this.vault.putManyJSON(entries);
        if (gone.length) await this.vault.deleteMany(gone);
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
    this.queueConfigSync(c.id);
  }

  private exportConfigs(): ConfigState {
    const dumps: Partial<Record<number, ConfigDump>> = {};
    for (const ns of USER_CONFIG_NAMESPACES) dumps[ns] = this.userConfigs[ns].dump();
    return { ...this.configs, dumps };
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

  // Message requests follow session-desktop (models/conversation.ts hasValidIncomingRequestValues /
  // hasValidOutgoingRequestValues, state/selectors/conversations.ts):
  //  - approved:   we accepted them (we sent them a message, or pressed Accept)
  //  - approvedMe: they accepted us (they sent us a message, or a MessageRequestResponse)
  //  - active:     the conversation was started or has had messages

  /** Someone we did not accept yet wrote to us, or a group invite from someone we did not accept. */
  isIncomingRequest(convoId: string): boolean {
    const c = this.convos.get(convoId);
    if (!c || !c.active || c.hidden || c.blocked) return false;
    if (isGroupId(convoId)) return !!this.groups.get(convoId)?.invitePending;
    return isSessionId(convoId) && convoId !== this.sessionId && !c.approved && c.approvedMe;
  }

  /** We started this conversation but they did not accept us yet. */
  isOutgoingRequest(convoId: string): boolean {
    const c = this.convos.get(convoId);
    if (!c || !c.active || c.blocked || (!isSessionId(convoId) && !isBlindedId(convoId)) || convoId === this.sessionId) return false;
    return !c.approvedMe;
  }

  private static byPriorityThenActivity(a: Conversation, b: Conversation) {
    return b.priority - a.priority || b.lastActivity - a.lastActivity;
  }

  conversationList(): Array<Conversation> {
    return [...this.convos.values()]
      .filter(c => {
        if (c.blocked || c.hidden) return false;
        if (isGroupId(c.id)) {
          const g = this.groups.get(c.id);
          return !!g && !g.invitePending;
        }
        if (isCommunityId(c.id)) return !!this.communities.get(c.id);
        // message requests (not approved by us) live in the separate "Message Requests" list
        return !!c.active && (c.approved || c.id === this.sessionId);
      })
      .sort(SessionClient.byPriorityThenActivity);
  }

  requestList(): Array<Conversation> {
    return [...this.convos.values()].filter(c => this.isIncomingRequest(c.id)).sort(SessionClient.byPriorityThenActivity);
  }

  /** What the "Message Requests" banner counts: requests with unread messages (like the official apps). */
  unreadRequestCount(): number {
    return this.requestList().filter(c => c.unread > 0 || c.markedUnread).length;
  }

  blockedList(): Array<Conversation> {
    return [...this.convos.values()].filter(c => c.blocked && isSessionId(c.id));
  }

  /** People we can invite to a group (session-desktop getPrivateContactsPubkeys: incl. message requests). */
  contactList(): Array<Conversation> {
    return [...this.convos.values()]
      .filter(c => isSessionId(c.id) && c.id !== this.sessionId && c.active && !c.blocked)
      .sort((a, b) => this.displayName(a.id).localeCompare(this.displayName(b.id)));
  }

  /** Both sides accepted each other (session-desktop isPrivateAndFriend). */
  isFriend(convoId: string): boolean {
    const c = this.convos.get(convoId);
    return !!c && isSessionId(convoId) && c.approved && c.approvedMe;
  }

  displayName(convoId: string): string {
    if (convoId === this.sessionId) return 'Note to Self';
    const c = this.convos.get(convoId);
    if (isGroupId(convoId)) return c?.name || this.groups.get(convoId)?.name || 'Unknown';
    if (isCommunityId(convoId)) return c?.name || this.communities.get(convoId)?.name || 'Unknown';
    if (isBlindedId(convoId)) return this.communities.profileOf(convoId)?.name || shortenId(convoId);
    return c?.nickname || c?.name || shortenId(convoId);
  }

  authorName(sessionId: string): string {
    if (this.isMe(sessionId)) return this.account.displayName || 'You';
    if (isBlindedId(sessionId)) return this.communities.profileOf(sessionId)?.name || shortenId(sessionId);
    const c = this.convos.get(sessionId);
    return c?.nickname || c?.name || shortenId(sessionId);
  }

  /**
   * A mention (session-desktop Mention): "You" for us (also our blinded IDs), else the name we
   * know them by, else the shortened ID.
   */
  mentionName(id: string): { name: string; me: boolean } {
    const key = id.toLowerCase();
    if (this.isMe(key)) return { name: 'You', me: true };
    return { name: this.authorName(key), me: false };
  }

  /** Text with its mentions (@ and an Account or blinded ID) as names (session-desktop getNotificationText). */
  withMentionNames(text: string): string {
    return text.replace(MENTION, (_, id: string) => `@${this.mentionName(id).name}`);
  }

  /** Our Account ID, or our blinded ID on the server of a community we are in. */
  isMe(id: string): boolean {
    return id === this.sessionId || (isBlindedId(id) && this.communities.isUs(id));
  }

  /** How we appear in a conversation: our Account ID, or in a community our blinded ID there. */
  meIn(convoId: string): string {
    const r = isCommunityId(convoId) ? this.communities.get(convoId) : undefined;
    return r ? this.communities.ourId(r) : this.sessionId;
  }

  /** The profile picture of us, of a conversation, or of a community member. */
  avatarOf(id: string): Avatar | undefined {
    if (id === 'me' || this.isMe(id)) return this.account.avatar;
    if (isBlindedId(id)) return this.communities.profileOf(id)?.avatar;
    return this.convos.get(id)?.avatar;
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

  /** (session-desktop _getGlobalUnreadCount: muted conversations do not count) */
  totalUnread(): number {
    let n = 0;
    for (const c of this.conversationList()) if (c.notify !== 'disabled') n += c.unread;
    return n;
  }

  /** session-desktop getNotificationsFor */
  notifySetting(convoId: string): NotifySetting {
    return this.convos.get(convoId)?.notify ?? 'all';
  }

  /** session-desktop useShowNotificationFor: not for Note to Self, requests, blocked or left chats */
  canSetNotify(convoId: string): boolean {
    const c = this.convos.get(convoId);
    if (!c || convoId === this.sessionId || c.blocked || this.isIncomingRequest(convoId)) return false;
    if (isGroupId(convoId)) {
      const g = this.groups.get(convoId);
      return !!g && !g.kicked && !g.destroyed && !g.invitePending;
    }
    if (isCommunityId(convoId)) return !!this.communities.get(convoId);
    return !!c.active && (this.isFriend(convoId) || isBlindedId(convoId));
  }

  /** session-desktop setNotificationForConvoId: All Messages, Mentions Only, Mute (kept on this device) */
  setNotify(convoId: string, value: NotifySetting) {
    const c = this.convos.get(convoId);
    if (!c || (c.notify ?? 'all') === value) return;
    c.notify = value === 'all' ? undefined : value;
    this.markDirty('convos');
    this.emit();
  }

  /** a message mentions us (any of our IDs), or answers one of ours (session-desktop notify: mentions_only) */
  mentionsUs(msg: Message): boolean {
    for (const m of (msg.body ?? '').matchAll(MENTION)) if (this.isMe(m[1].toLowerCase())) return true;
    return !!msg.quote && this.isMe(msg.quote.author);
  }

  configNotice(): string | null {
    const { legacyGroups: g } = userGroupsOtherCounts(this.userConfigs[5]);
    if (!g) return null;
    return `${g} legacy group${g > 1 ? 's' : ''} from your account ${g > 1 ? 'are' : 'is'} not shown: Session replaced legacy groups with the current groups.`;
  }

  private newConvo(id: string): Conversation {
    const now = Date.now();
    return {
      id,
      profileUpdatedAt: 0,
      approved: false,
      approvedMe: false,
      active: false,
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
    c.autoDownload = true;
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
    if (this.pendingReactions.length) {
      const now = Date.now();
      const waiting = this.pendingReactions;
      this.pendingReactions = [];
      for (const p of waiting) {
        if (now - p.at > 10 * 60_000) continue;
        if (p.convoId === m.convoId && p.r.author === m.author && num(p.r.id) === m.sentAt) this.applyReaction(p.convoId, p.reactor, p.r);
        else this.pendingReactions.push(p);
      }
    }
  }

  // ===================================================================== settings & profile

  updateSettings(patch: Partial<Settings>) {
    this.settings = { ...this.settings, ...patch };
    this.markDirty('settings');
    this.emit();
  }

  private nowSeconds() {
    return Math.floor(this.net.now() / 1000);
  }

  setDisplayName(name: string) {
    // libsession: at most 100 bytes
    const trimmed = new TextDecoder().decode(utf8Truncate(name.trim(), 100)).trim();
    if (!trimmed) throw new Error('Display name cannot be empty');
    this.account.displayName = trimmed;
    this.account.profileUpdatedAt = this.nowSeconds();
    this.markDirty('account');
    this.withConfig(() => profileSetName(this.userConfigs[2], trimmed, this.account.profileUpdatedAt));
    this.emit();
  }

  /** Upload a new profile picture (already square/resized by the UI). */
  async setAvatar(data: Uint8Array, contentType: string) {
    const { encrypted, key } = attachmentEncrypt(this.id.seed, data, AttachmentDomain.PROFILE_PIC);
    const up = await uploadToFileServer(this.net, encrypted);
    await this.vault.putBytes('avatar:me', data);
    this.account.avatar = { url: up.url, key, localId: 'avatar:me', contentType, state: 'ready', uploadedAt: Date.now() };
    this.account.profileUpdatedAt = this.nowSeconds();
    this.markDirty('account');
    this.withConfig(() => profileSetPic(this.userConfigs[2], { url: up.url, key }, this.account.profileUpdatedAt));
    this.emit();
  }

  async removeAvatar() {
    this.account.avatar = undefined;
    await this.vault.delete('avatar:me').catch(() => undefined);
    this.account.profileUpdatedAt = this.nowSeconds();
    this.markDirty('account');
    this.withConfig(() => profileSetPic(this.userConfigs[2], null, this.account.profileUpdatedAt));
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
    this.account.profileUpdatedAt = this.nowSeconds();
    this.markDirty('account');
    // session-desktop AvatarReuploadJob: the same picture, uploaded again
    this.withConfig(() => profileSetReuploadPic(this.userConfigs[2], { url: up.url, key }, this.account.profileUpdatedAt));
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
    const key = convoId === 'me' || this.isMe(convoId) ? 'avatar:me' : `avatar:${convoId}`;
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
      const av = isMe ? this.account.avatar : this.avatarOf(convoId);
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
        this.avatarRetries.delete(convoId);
      } catch (e) {
        const gone = e instanceof FileNotFoundError;
        this.log(gone ? 'info' : 'warn', `avatar download failed: ${(e as Error).message}`);
        av.state = 'failed';
        // like session-desktop's AvatarDownloadJob: try again later (a path or the file server may be
        // down), unless the file is gone (it expired)
        const n = (this.avatarRetries.get(convoId) ?? 0) + 1;
        this.avatarRetries.set(convoId, n);
        if (n <= 6 && !this.stopped && !gone) {
          setTimeout(() => {
            const cur = isMe ? this.account.avatar : this.avatarOf(convoId);
            if (!this.stopped && cur?.url === av.url && cur.state === 'failed') void this.downloadAvatar(convoId);
          }, Math.min(300_000, 10_000 * 2 ** (n - 1)));
        }
      }
      if (isMe) this.markDirty('account');
      else if (isBlindedId(convoId)) this.communities.profilesChanged();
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
      const visible = this.isVisible();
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
    this.communities.pollNow();
  }

  /** @internal the window is visible (polls are more frequent then) */
  isVisible(): boolean {
    return this.hooks.isVisible ? this.hooks.isVisible() : true;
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
      if (this.poll.wipedAt) {
        // senders stamp their messages with network time: the moment of the wipe in network time
        this.poll.ignoreBefore = this.poll.wipedAt - (Date.now() - this.net.now());
        delete this.poll.wipedAt;
        this.markDirty('poll');
      }
      if (this.poll.deleteSwarm) await this.deleteSwarmMessages().catch(e => this.log('warn', `could not delete the messages in our swarm: ${(e as Error).message}`));
      if (this.poll.ignoreBefore && Date.now() > this.poll.ignoreBefore + TTL.CONTENT + 86400_000) {
        delete this.poll.ignoreBefore;
        this.markDirty('poll');
      }
      const swarm = await this.net.getSwarm(this.sessionId);
      const preferred = swarm[this.pollNodeIdx++ % swarm.length];
      const sizes = maxSizeMap(USER_NAMESPACES);
      // session-desktop: the TTL of our configs is extended (at most hourly) along with a poll
      const extend = this.configs.synced && Date.now() - this.lastConfigTtlExtension >= CONFIG_TTL_EXTENSION_INTERVAL ? this.activeConfigHashes() : [];
      const { node, results } = await this.net.swarmBatch(
        this.sessionId,
        (n: Snode) => {
          const now = this.net.now();
          const reqs: Array<{ method: string; params: unknown }> = USER_NAMESPACES.map(ns =>
            retrieveRequest(this.id, ns, this.poll.lastHashes[`${n.ed25519}:${ns}`] ?? '', now, sizes.get(ns))
          );
          if (extend.length) reqs.push(expireRequest(this.id, extend, now + TTL.CONFIG, ''));
          return reqs;
        },
        { preferred }
      );
      const byNs = new Map<number, Array<RetrievedMessage>>();
      const configOk = new Set<number>();
      let configMore = false;
      results.forEach((r, i) => {
        if (i >= USER_NAMESPACES.length) {
          if (r.code === 200) this.lastConfigTtlExtension = Date.now();
          return;
        }
        const ns = USER_NAMESPACES[i];
        if (r.code !== 200) {
          this.log('warn', `retrieve ns ${ns} returned ${r.code}`);
          return;
        }
        const msgs = ((r.body.messages as Array<RetrievedMessage>) ?? []).filter(m => m && typeof m.hash === 'string' && typeof m.data === 'string');
        if (r.body.more) {
          more = true;
          if (ns !== NS.Default) configMore = true;
        }
        if (ns !== NS.Default) configOk.add(ns);
        if (msgs.length) this.poll.lastHashes[`${node.ed25519}:${ns}`] = msgs[msgs.length - 1].hash;
        byNs.set(ns, msgs);
      });
      this.markDirty('poll');
      // configs first (like session-desktop): they carry profiles, contacts, groups and read state
      for (const ns of [NS.UserProfile, NS.Contacts, NS.UserGroups, NS.ConvoInfoVolatile] as const) {
        const msgs = byNs.get(ns);
        if (msgs?.length) this.handleConfigMessages(ns, msgs);
      }
      if (!this.configs.synced && USER_CONFIG_NAMESPACES.every(ns => configOk.has(ns)) && !configMore) this.finishFirstConfigSync();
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

  // ===================================================================== user configs
  //
  // The user configs (libsession: UserProfile, Contacts, ConvoInfoVolatile, UserGroups) are the state
  // shared by all devices of the account, like session-desktop's libsession wrappers: local changes
  // are written into them (session-desktop commitConversationAndRefreshWrapper) and pushed
  // (UserSyncJob); merged changes from other devices are applied locally (receiver/configMessage.ts).

  private handleConfigMessages(ns: UserConfigNs, msgs: Array<RetrievedMessage>) {
    const cfg = this.userConfigs[ns];
    const before = { seqno: cfg.seqno, data: btEncode(cfg.data) };
    const input: Array<{ hash: string; data: Uint8Array }> = [];
    for (const m of msgs) {
      try {
        input.push({ hash: m.hash, data: fromBase64(m.data) });
      } catch {
        /* not base64: ignore */
      }
    }
    let good: Set<string>;
    try {
      good = cfg.merge(input);
    } catch (e) {
      this.log('warn', `config ns ${ns} merge failed: ${(e as Error).message}`);
      return;
    }
    // session-desktop latestUser*EnvelopeTimestamp (from configs pushed by our other devices)
    const ts = Math.max(0, ...msgs.filter(m => good.has(m.hash) && !this.ownConfigHashes.has(m.hash)).map(m => m.timestamp ?? 0));
    if (ts) (this.configs.latestTs ??= {})[ns] = Math.max(this.configs.latestTs?.[ns] ?? 0, ts);
    this.markDirty('configs');
    if (cfg.seqno !== before.seqno || !bytesEqual(btEncode(cfg.data), before.data)) {
      try {
        if (ns === 2) this.applyUserProfileConfig();
        else if (ns === 3) this.applyContactsConfig();
        else if (ns === 5) this.applyUserGroupsConfig();
        else this.applyConvoInfoConfig();
      } catch (e) {
        this.log('warn', `config ns ${ns} apply failed: ${(e as Error).message}`);
      }
    }
    if (cfg.needsPush()) this.schedulePush();
  }

  /** session-desktop handleUserProfileUpdate */
  private applyUserProfileConfig() {
    const p = profileGet(this.userConfigs[2]);
    const blindedRequests = profileGetBlindedMsgReqs(this.userConfigs[2]);
    if (blindedRequests !== null && blindedRequests !== this.settings.communityMessageRequests) this.updateSettings({ communityMessageRequests: blindedRequests });
    const nts = this.getOrCreateConvo(this.sessionId);
    const hidden = p.ntsPriority < 0;
    const priority = Math.max(0, p.ntsPriority);
    const mode: ExpirationMode = p.ntsExpirySeconds > 0 ? 'deleteAfterSend' : 'off';
    if (nts.hidden !== hidden || nts.priority !== priority || nts.expirationMode !== mode || nts.expirationSeconds !== p.ntsExpirySeconds) {
      Object.assign(nts, { hidden, priority, expirationMode: mode, expirationSeconds: p.ntsExpirySeconds });
      this.touchConvo(nts);
    }
    const a = this.account;
    // session-desktop SessionProfileChanges.shouldApplyChange: only a newer profile is applied
    const newer = p.profileUpdatedSeconds > a.profileUpdatedAt || (!p.profileUpdatedSeconds && !a.profileUpdatedAt);
    if (newer || !a.displayName) {
      if (p.name) a.displayName = p.name;
      if (newer) {
        if (p.pic) {
          if (!a.avatar || a.avatar.url !== p.pic.url || !bytesEqual(a.avatar.key, p.pic.key)) {
            a.avatar = { url: p.pic.url, key: p.pic.key, state: 'pending' };
            void this.downloadAvatar('me');
          }
        } else if (a.avatar) {
          a.avatar = undefined;
          void this.vault.delete('avatar:me').catch(() => undefined);
        }
      }
      a.profileUpdatedAt = Math.max(a.profileUpdatedAt, p.profileUpdatedSeconds);
      this.markDirty('account');
      this.log('info', `profile from the synced config (name: ${p.name ? 'yes' : 'no'}, picture: ${p.pic ? 'yes' : 'no'})`);
    } else this.reconcileProfile();
  }

  /** Our profile is newer than the synced one (e.g. changed here before configs were synced): write it. */
  private reconcileProfile() {
    if (!this.configs.synced) return;
    const cfg = this.userConfigs[2];
    const p = profileGet(cfg);
    const a = this.account;
    if (a.profileUpdatedAt <= p.profileUpdatedSeconds) return;
    this.withConfig(() => {
      let changed = false;
      if (a.displayName && a.displayName !== p.name) changed = profileSetName(cfg, new TextDecoder().decode(utf8Truncate(a.displayName, 100)), a.profileUpdatedAt) || changed;
      const pic = a.avatar?.url && a.avatar.key?.length === 32 ? { url: a.avatar.url, key: a.avatar.key } : null;
      if ((pic?.url ?? '') !== (p.pic?.url ?? '')) changed = profileSetPic(cfg, pic, a.profileUpdatedAt) || changed;
      return changed;
    });
  }

  /** session-desktop handleContactsUpdate */
  private applyContactsConfig() {
    const contacts = contactsGetAll(this.userConfigs[3]);
    const listed = new Set(contacts.map(k => k.id));
    if (this.configs.synced) {
      // contacts deleted on another device (session-desktop getContactsToRemoveFromDB)
      for (const c of [...this.convos.values()]) {
        if (!isSessionId(c.id) || c.id === this.sessionId || !c.active || listed.has(c.id)) continue;
        // a conversation just opened here, before anything was sent, stays
        if (c.id === this.openConvo && !c.approved && !c.approvedMe) continue;
        this.resetContact(c.id);
        this.withConfig(() => volatileErase1o1(this.userConfigs[4], c.id));
      }
    }
    for (const k of contacts) {
      if (k.id === this.sessionId) continue;
      const c = this.getOrCreateConvo(k.id);
      const hidden = k.priority < 0;
      // hidden on another device ("Delete Conversation"): its messages go here too
      if (hidden && !c.hidden) this.clearMessagesLocal(c.id);
      Object.assign(c, {
        nickname: k.nickname || undefined,
        hidden,
        priority: Math.max(0, k.priority),
        approved: k.approved,
        approvedMe: k.approvedMe,
        blocked: k.blocked,
        expirationMode: k.expirationMode,
        expirationSeconds: k.expirationSeconds,
      } satisfies Partial<Conversation>);
      if (!c.active && k.createdSeconds) {
        c.active = true;
        if (!this.messages.get(c.id)?.length) c.lastActivity = k.createdSeconds * 1000;
      }
      // their profile, if newer than what we have
      if (k.profileUpdatedSeconds > c.profileUpdatedAt || (!k.profileUpdatedSeconds && !c.profileUpdatedAt) || !c.name) {
        if (k.name) c.name = k.name;
        if (k.pic) {
          if (!c.avatar || c.avatar.url !== k.pic.url || !bytesEqual(c.avatar.key, k.pic.key)) {
            c.avatar = { url: k.pic.url, key: k.pic.key, state: 'pending' };
            void this.downloadAvatar(k.id);
          }
        } else if (k.profileUpdatedSeconds > c.profileUpdatedAt && c.avatar) {
          c.avatar = undefined;
          void this.vault.delete(`avatar:${k.id}`).catch(() => undefined);
        }
        c.profileUpdatedAt = Math.max(c.profileUpdatedAt, k.profileUpdatedSeconds);
      }
      this.touchConvo(c);
    }
    this.log('info', `contacts from the synced config: ${contacts.length}`);
  }

  /** session-desktop handleConvoInfoVolatileUpdate: read positions and "Mark unread" */
  private applyConvoInfoConfig() {
    const cfg = this.userConfigs[4];
    const communities = volatileGetAllCommunities(cfg).flatMap(v => {
      const r = this.communities.find(v.base, v.room);
      return r ? [{ id: r.id, lastReadMs: v.lastReadMs, unread: v.unread }] : [];
    });
    for (const v of [...volatileGetAll1o1(cfg), ...volatileGetAllGroups(cfg), ...communities]) {
      const c = this.convos.get(v.id);
      if (!c) continue;
      let changed = false;
      if (v.lastReadMs > c.lastReadTs) {
        c.lastReadTs = v.lastReadMs;
        this.recomputeUnread(c);
        changed = true;
      }
      if (!!c.markedUnread !== v.unread) {
        c.markedUnread = v.unread;
        changed = true;
      }
      if (changed) this.touchConvo(c);
    }
  }

  /** session-desktop handleGroupUpdate (03 groups) */
  private applyUserGroupsConfig() {
    const cfg = this.userConfigs[5];
    // what a merge can bring back of a group that was erased on another device
    let changed = false;
    for (const g of userGroupsGetAll(cfg)) if (isErasedGroupStub(g)) changed = userGroupsErase(cfg, g.id) || changed;
    if (changed) this.configChanged();
    this.groups.applyUserGroups(userGroupsGetAll(cfg), !!this.configs.synced);
    this.communities.applyUserGroups(userGroupsCommunities(cfg), !!this.configs.synced);
  }

  /** @internal where a joined community was read up to on our other devices (ConvoInfoVolatile) */
  communityReadPosition(r: { base: string; room: string }): number {
    return volatileGetAllCommunities(this.userConfigs[4]).find(x => this.communities.sameRoom(x, r))?.lastReadMs ?? 0;
  }

  /** First complete fetch of the configs: from now on local changes are pushed; local-only data is added. */
  private finishFirstConfigSync() {
    this.configs.synced = true;
    this.markDirty('configs');
    const cfg = this.userConfigs;
    this.withConfig(() => {
      let changed = false;
      const p = profileGet(cfg[2]);
      const a = this.account;
      // a profile set in this browser that the synced profile does not have
      if (a.displayName && (!p.name || a.profileUpdatedAt > p.profileUpdatedSeconds) && a.displayName !== p.name) {
        changed = profileSetName(cfg[2], new TextDecoder().decode(utf8Truncate(a.displayName, 100)), a.profileUpdatedAt || this.nowSeconds()) || changed;
      }
      if (a.avatar?.url && a.avatar.key?.length === 32 && (!p.pic || a.profileUpdatedAt > p.profileUpdatedSeconds) && a.avatar.url !== p.pic?.url) {
        changed = profileSetPic(cfg[2], { url: a.avatar.url, key: a.avatar.key }, a.profileUpdatedAt || this.nowSeconds()) || changed;
      }
      for (const c of this.convos.values()) changed = this.syncConvoToConfigs(c) || changed;
      for (const g of this.groups.all()) if (!userGroupsGet(cfg[5], g.id)) changed = this.writeGroupToConfig(g) || changed;
      return changed;
    });
    this.log('info', 'user configs synced');
  }

  /** something is waiting to be pushed to the user configs */
  needsConfigPush(): boolean {
    return this.configSyncQueue.size > 0 || USER_CONFIG_NAMESPACES.some(ns => this.userConfigs[ns].needsPush());
  }

  private activeConfigHashes(): Array<string> {
    return [...new Set(USER_CONFIG_NAMESPACES.flatMap(ns => this.userConfigs[ns].activeHashes()))];
  }

  /** Runs a change to the user configs (once they are synced) and pushes the result. */
  private withConfig(fn: () => boolean) {
    if (!this.configs.synced) return;
    try {
      if (fn()) this.configChanged();
    } catch (e) {
      this.log('warn', `config update failed: ${(e as Error).message}`);
    }
  }

  private configChanged() {
    this.markDirty('configs');
    this.schedulePush();
  }

  private queueConfigSync(id: string) {
    if (!this.configs.synced) return;
    this.configSyncQueue.add(id);
    if (!this.configSyncTimer) this.configSyncTimer = setTimeout(() => this.flushConfigSync(), 0);
  }

  /** @internal writes the queued conversation changes into the user configs */
  flushConfigSync() {
    if (this.configSyncTimer) clearTimeout(this.configSyncTimer);
    this.configSyncTimer = null;
    const ids = [...this.configSyncQueue];
    this.configSyncQueue.clear();
    this.withConfig(() => {
      let changed = false;
      for (const id of ids) {
        const c = this.convos.get(id);
        if (c) changed = this.syncConvoToConfigs(c) || changed;
      }
      return changed;
    });
  }

  /** session-desktop insertContactFromDBIntoWrapperAndRefresh / insertConvoFromDBIntoWrapperAndRefresh / ... */
  private syncConvoToConfigs(c: Conversation): boolean {
    const cfg = this.userConfigs;
    const nowMs = Date.now();
    let changed = false;
    if (c.id === this.sessionId) {
      changed = profileSetNtsPriority(cfg[2], c.hidden ? -1 : c.priority) || changed;
      changed = profileSetNtsExpiry(cfg[2], c.expirationMode === 'deleteAfterSend' ? c.expirationSeconds : 0) || changed;
      changed = volatileSet1o1(cfg[4], c.id, c.lastReadTs, !!c.markedUnread, nowMs) || changed;
    } else if (isSessionId(c.id)) {
      // session-desktop isContactToStoreInWrapper: every 1:1 conversation that was started or had messages
      if (!c.active) return false;
      changed =
        contactsSet(
          cfg[3],
          {
            id: c.id,
            name: c.name,
            nickname: c.nickname ? new TextDecoder().decode(utf8Truncate(c.nickname, 100)) : undefined,
            approved: c.approved,
            approvedMe: c.approvedMe,
            blocked: c.blocked,
            priority: c.hidden ? -1 : c.priority,
            expirationMode: c.expirationMode,
            expirationSeconds: c.expirationSeconds,
            profileUpdatedSeconds: c.profileUpdatedAt,
            pic: c.avatar?.url && c.avatar.key?.length === 32 ? { url: c.avatar.url, key: c.avatar.key } : null,
          },
          this.nowSeconds()
        ) || changed;
      changed = volatileSet1o1(cfg[4], c.id, c.lastReadTs, !!c.markedUnread, nowMs) || changed;
    } else if (isGroupId(c.id) && this.groups.get(c.id)) {
      // for groups only the priority comes from the conversation (session-desktop)
      if (userGroupsGet(cfg[5], c.id)) changed = userGroupsSet(cfg[5], { id: c.id, priority: c.priority }) || changed;
      if (c.active) changed = volatileSetGroup(cfg[4], c.id, c.lastReadTs, !!c.markedUnread, nowMs) || changed;
    } else if (isCommunityId(c.id)) {
      // session-desktop insertCommunityIntoWrapper and insertConvoFromDBIntoWrapperAndRefresh (Community)
      const r = this.communities.get(c.id);
      if (!r) return false;
      const ref = this.communityConfigRef(r);
      changed = userGroupsSetCommunity(cfg[5], ref, c.priority) || changed;
      changed = volatileSetCommunity(cfg[4], ref, c.lastReadTs, !!c.markedUnread, nowMs) || changed;
    }
    return changed;
  }

  /**
   * How a room is written in the UserGroups config: Session's server can be there as http:// (older
   * clients) where this client uses https://; the entry there is used rather than adding another.
   */
  private communityConfigRef(r: { base: string; room: string; pubkey: string }): { base: string; room: string; pubkey: string } {
    const e = userGroupsCommunities(this.userConfigs[5]).find(x => this.communities.sameRoom(x, r));
    return e ? { base: e.base, room: e.room, pubkey: e.pubkey } : { base: r.base, room: r.room, pubkey: r.pubkey };
  }

  /** @internal UserGroups (and ConvoInfoVolatile) changes made by the community manager */
  configCommunities(fn: (ops: { set: (r: { base: string; room: string; pubkey: string }, priority: number) => boolean; erase: (r: { base: string; room: string; pubkey: string }) => boolean }) => boolean) {
    this.withConfig(() =>
      fn({
        set: (r, priority) => userGroupsSetCommunity(this.userConfigs[5], this.communityConfigRef(r), priority),
        erase: r => {
          const ref = this.communityConfigRef(r);
          const a = userGroupsEraseCommunity(this.userConfigs[5], ref);
          const b = volatileEraseCommunity(this.userConfigs[4], ref);
          return a || b;
        },
      })
    );
  }

  private writeGroupToConfig(g: GroupState): boolean {
    const cfg = this.userConfigs[5];
    const c = this.convos.get(g.id);
    let changed = userGroupsSet(cfg, {
      id: g.id,
      name: g.info?.name ?? g.name ?? c?.name,
      joinedSeconds: Math.floor(g.joinedAt / 1000),
      invitePending: g.invitePending,
      secretKey: g.adminSeed ? sodium().crypto_sign_seed_keypair(g.adminSeed).privateKey : undefined,
      authData: g.authData,
      priority: c?.priority ?? 0,
    });
    if (g.destroyed) changed = userGroupsMarkDestroyed(cfg, g.id) || changed;
    else if (g.kicked) changed = userGroupsMarkKicked(cfg, g.id) || changed;
    return changed;
  }

  /** @internal UserGroups changes made by the group manager (session-desktop UserGroupsWrapperActions) */
  configGroups(fn: (cfg: UserConfig) => boolean) {
    this.withConfig(() => fn(this.userConfigs[5]));
  }

  /** @internal a group left, deleted or declined: removed from UserGroups and ConvoInfoVolatile */
  configForgetGroup(groupId: string) {
    this.withConfig(() => {
      const a = userGroupsErase(this.userConfigs[5], groupId);
      const b = volatileEraseGroup(this.userConfigs[4], groupId);
      return a || b;
    });
  }

  private schedulePush(delayMs = 1500) {
    if (!this.configs.synced || this.stopped || this.pushTimer) return;
    this.pushTimer = setTimeout(() => {
      this.pushTimer = null;
      void this.pushConfigs();
    }, delayMs);
  }

  /**
   * session-desktop UserSyncJob: stores the changed user configs in our swarm (one `sequence`
   * request) and deletes the config messages they replace, then confirms what was stored.
   */
  async pushConfigs(): Promise<void> {
    if (this.pushing) return this.pushing;
    if (!this.configs.synced) return;
    this.flushConfigSync();
    const pending = USER_CONFIG_NAMESPACES.filter(ns => this.userConfigs[ns].needsPush());
    if (!pending.length) return;
    this.pushing = (async () => {
      const pushes = pending.map(ns => ({ ns, ...this.userConfigs[ns].push() }));
      const obsolete = [...new Set(pushes.flatMap(p => p.obsolete))];
      this.markDirty('configs');
      try {
        const { results } = await this.net.swarmBatch(
          this.sessionId,
          () => {
            const now = this.net.now();
            const reqs: Array<{ method: string; params: unknown }> = pushes.flatMap(p => p.messages.map(m => storeOwnRequest(this.id, p.ns, m, TTL.CONFIG, now)));
            if (obsolete.length) reqs.push(deleteHashesRequest(this.id, obsolete));
            return reqs;
          },
          { method: 'sequence' }
        );
        let i = 0;
        let failed = false;
        for (const p of pushes) {
          const hashes = results.slice(i, i + p.messages.length).map(r => (r?.code === 200 && typeof r.body?.hash === 'string' ? r.body.hash : null));
          i += p.messages.length;
          if (hashes.length === p.messages.length && hashes.every(h => h)) {
            this.userConfigs[p.ns].confirmPushed(p.seqno, hashes as Array<string>);
            for (const h of hashes as Array<string>) this.ownConfigHashes.add(h);
          } else failed = true;
        }
        if (failed) throw new Error('not all config messages were stored');
        this.pushFailures = 0;
        this.log('info', `pushed user configs ${pushes.map(p => `${p.ns}#${p.seqno}`).join(', ')}`);
      } catch (e) {
        // the replaced messages are deleted with the next push instead
        for (const p of pushes) for (const h of p.obsolete) this.userConfigs[p.ns].old.add(h);
        this.pushFailures++;
        this.log('warn', `config push failed: ${(e as Error).message}`);
      } finally {
        this.markDirty('configs');
      }
    })().finally(() => {
      this.pushing = null;
      if (USER_CONFIG_NAMESPACES.some(ns => this.userConfigs[ns].needsPush())) this.schedulePush(this.pushFailures ? Math.min(60_000, 5000 * this.pushFailures) : 1500);
    });
    return this.pushing;
  }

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
    // deleted chats stay deleted, even if a service node still had some of their messages
    if (d.envelopeTimestamp < this.ignoreBefore) return;
    try {
      await this.handleContent(d, m);
    } catch (e) {
      this.log('warn', `failed to handle message: ${(e as Error).message}`);
    }
  }

  private async handleContent(d: Decoded1o1, m: RetrievedMessage, opts: { community?: boolean } = {}) {
    const { content } = d;
    const sender = d.senderSessionId;
    const sentAt = d.envelopeTimestamp;
    const sig = num(content.sigTimestamp);
    // (session-desktop shouldProcessContentMessage: messages through a community inbox have the
    // server's time, within 6 hours of their own)
    if (sig && sentAt && (opts.community ? Math.abs(sig - sentAt) > 6 * 3600_000 : sig !== sentAt)) {
      this.log('warn', 'dropping message: envelope/content timestamps differ');
      return;
    }
    const fromUs = sender === this.sessionId;
    // someone we wrote to from a community answers with their Account ID: one conversation from now on
    if (!fromUs && isSessionId(sender)) {
      const blinded = this.communities.blindedConversationsOf(sender);
      if (blinded.length) this.mergeBlinded(sender, blinded);
    }
    if (!fromUs && this.convos.get(sender)?.blocked && !content.dataMessage?.groupUpdateMessage?.promoteMessage) return;

    if (content.dataMessage) return this.handleDataMessage(d, m, content.dataMessage as SessionProtos.DataMessage);
    if (content.receiptMessage) return this.handleReceipt(sender, content.receiptMessage);
    if (content.typingMessage) return this.handleTyping(sender, sentAt, content.typingMessage);
    if (content.unsendRequest) return this.handleUnsend(sender, content.unsendRequest);
    if (content.messageRequestResponse) {
      // session-desktop handleMessageRequestResponse: they accepted our message request
      if (fromUs || !content.messageRequestResponse.isApproved || !isSessionId(sender)) return;
      if (this.shouldDropPrivateMessage(sender, sentAt)) return;
      const c = this.getOrCreateConvo(sender);
      const firstTime = !c.approvedMe;
      c.approvedMe = true;
      if (!c.active) {
        c.active = true;
        c.lastActivity = Math.max(c.lastActivity, sentAt);
      }
      c.hidden = false;
      this.applyIncomingProfile(sender, content.messageRequestResponse.profile, content.messageRequestResponse.profileKey);
      this.touchConvo(c);
      if (firstTime) this.addSystemMessage(sender, sender, sentAt, 'request-accepted', m.hash);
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
    expiration?: { mode: ExpirationMode; seconds: number },
    update?: Message['update']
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
      update,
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
    const target = fromUs ? syncTarget : sender;
    if (target && this.shouldDropPrivateMessage(target, sentAt)) return;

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
    if (!fromUs && this.convos.get(sender)?.blocked) return;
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

    if (!isGroup && convoId !== this.sessionId) {
      if (fromUs) c.approved = true; // we sent them a message from another of our devices
      else {
        // a reply from someone who had not accepted our request yet counts as accepting it
        // (older clients do not send a MessageRequestResponse)
        if (this.isOutgoingRequest(convoId)) this.addSystemMessage(convoId, sender, sentAt - 1, 'request-accepted');
        c.approvedMe = true;
      }
    }
    // a conversation is resurfaced by someone else writing; our own synced messages do not unhide it
    if (!fromUs) c.hidden = false;
    c.active = true;
    c.lastActivity = Math.max(c.lastActivity, sentAt);
    this.insertMessage(msg);
    // ours (from another device): read up to it (session-desktop markConvoAsReadIfOutgoingMessage)
    if (fromUs && sentAt > c.lastReadTs) {
      c.lastReadTs = sentAt;
      this.recomputeUnread(c);
    }
    if (!fromUs) {
      if (sentAt > c.lastReadTs) c.unread++;
      // the first message of a new request brings the hidden "Message Requests" banner back
      if (this.settings.hideMessageRequests && this.isIncomingRequest(convoId) && (this.messages.get(convoId) ?? []).filter(x => !x.outgoing && x.kind === 'visible').length < 2) {
        this.updateSettings({ hideMessageRequests: false });
      }
      this.maybeNotify(c, msg);
    }
    this.touchConvo(c);
    if (this.shouldAutoDownload(c, msg)) for (const a of attachments) void this.downloadAttachment(msg.id, a.id);
  }

  /** @internal a message of a community, new here (client/communities.ts); `initial`: fetched when joining */
  receiveCommunityMessage(roomId: string, msg: Message, initial: boolean) {
    const c = this.convos.get(roomId);
    if (!c || this.findMessage(roomId, msg.author, msg.sentAt)) return;
    c.lastActivity = Math.max(c.lastActivity, msg.sentAt);
    this.insertMessage(msg);
    if (!msg.outgoing && msg.sentAt > c.lastReadTs) {
      c.unread++;
      if (!initial) this.maybeNotify(c, msg);
    }
    // ours (from another device): read up to it (session-desktop markConvoAsReadIfOutgoingMessage)
    if (msg.outgoing && msg.sentAt > c.lastReadTs) {
      c.lastReadTs = msg.sentAt;
      this.recomputeUnread(c);
    }
    this.touchConvo(c);
    // (session-desktop: attachments in communities are always trusted)
    for (const a of msg.attachments) void this.downloadAttachment(msg.id, a.id);
  }

  /**
   * @internal a message request from someone met in a community (session-desktop
   * handleInboxOutboxMessages: through our inbox on its server, their Account ID in it), handled
   * like a 1:1 message from them.
   */
  async receiveInboxMessage(sender: string, sentAt: number, content: SessionProtos.Content, contentBytes: Uint8Array): Promise<boolean> {
    if (!isSessionId(sender) || sender === this.sessionId || sentAt < this.ignoreBefore) return false;
    await this.handleContent({ envelopeTimestamp: sentAt, senderSessionId: sender, senderEdPk: new Uint8Array(0), content, contentBytes }, { hash: '', data: '' }, { community: true });
    return true;
  }

  /**
   * @internal what we sent to a blinded ID (our outbox, from here or another device): in the chat
   * with them (their Account ID's, once known), which is then accepted by us.
   */
  receiveOutboxMessage(recipient: string, server: { base: string; pubkey: string; origin?: string }, sentAt: number, content: SessionProtos.Content): boolean {
    const dm = content.dataMessage;
    if (!dm || sentAt < this.ignoreBefore) return false;
    const target = this.communities.resolveBlinded(recipient) ?? recipient;
    if (this.findMessage(target, this.sessionId, sentAt)) return false;
    const c = this.getOrCreateConvo(target);
    if (isBlindedId(target) && !c.blindedServer) c.blindedServer = server;
    // (session-desktop: "so that the conversation appears on restore from seed")
    c.approved = true;
    void this.ingestDataMessage({ convoId: target, sender: this.sessionId, sentAt, hash: '', content, dm: dm as SessionProtos.DataMessage, isGroup: false }).catch(e =>
      this.log('warn', `outbox message: ${(e as Error).message}`)
    );
    return true;
  }

  /**
   * "Message" in the profile of a community member: the 1:1 chat with them if we know their Account
   * ID, else a chat through the server's inbox, by their blinded ID (session-desktop UserProfileModal).
   */
  startBlindedConversation(roomId: string, blindedId: string): string {
    if (!isBlindedId(blindedId)) throw new Error('Not a blinded ID');
    const known = this.communities.resolveBlinded(blindedId);
    if (known) {
      this.startConversation(known);
      return known;
    }
    const server = this.communities.serverOfRoom(roomId);
    if (!server) throw new Error('You are not a member of this community');
    const c = this.getOrCreateConvo(blindedId);
    c.blindedServer = { ...server, origin: roomId };
    if (!c.active) {
      c.active = true;
      c.lastActivity = Date.now();
    }
    c.hidden = false;
    this.touchConvo(c);
    this.emit();
    return blindedId;
  }

  /** session-desktop handleMessageRequestResponse (convosToMerge): blinded chats become the chat with their Account ID */
  private mergeBlinded(sessionId: string, blindedIds: Array<string>) {
    const c = this.getOrCreateConvo(sessionId);
    for (const bid of blindedIds) {
      const b = this.convos.get(bid);
      if (!b) continue;
      if (b.blindedServer) this.communities.learnBlinded(bid, sessionId, b.blindedServer.pubkey);
      for (const m of this.messages.get(bid) ?? []) {
        m.convoId = sessionId;
        if (!m.outgoing) m.author = sessionId;
        if (!this.findMessage(sessionId, m.author, m.sentAt)) this.insertMessage(m);
      }
      c.approved = c.approved || b.approved;
      c.active = true;
      c.hidden = false;
      c.priority = Math.max(c.priority, b.priority);
      c.lastActivity = Math.max(c.lastActivity, b.lastActivity);
      c.lastReadTs = Math.max(c.lastReadTs, b.lastReadTs);
      if (this.openConvo === bid) this.openConvo = sessionId;
      this.convos.delete(bid);
      this.messages.delete(bid);
      this.touchMessages(bid);
      void this.vault.delete(`avatar:${bid}`).catch(() => undefined);
      this.log('info', `merged a blinded conversation into ${sessionId.slice(0, 8)}…`);
    }
    this.recomputeUnread(c);
    this.markDirty('convos');
    this.touchConvo(c);
    this.emit();
  }

  /** "Community Message Requests" (session-desktop setEnableBlindedMsgRequest: also in the UserProfile config) */
  setCommunityMessageRequests(on: boolean) {
    this.updateSettings({ communityMessageRequests: on });
    this.withConfig(() => profileSetBlindedMsgReqs(this.userConfigs[2], on, this.nowSeconds()));
    if (on) this.communities.pollNow();
  }

  /** @internal a message removed entirely (a community message deleted on the server) */
  dropMessage(m: Message) {
    const list = this.messages.get(m.convoId);
    if (!list) return;
    const i = list.indexOf(m);
    if (i < 0) return;
    list.splice(i, 1);
    for (const a of m.attachments) void this.vault.delete(`att:${a.id}`).catch(() => undefined);
    this.touchMessages(m.convoId);
    const c = this.convos.get(m.convoId);
    if (c && !m.outgoing && m.sentAt > c.lastReadTs) {
      this.recomputeUnread(c);
      this.touchConvo(c);
    }
  }

  /** @internal a message's time changed (a community message has the server's time once posted) */
  moveMessage(m: Message, sentAt: number) {
    if (m.sentAt === sentAt) return;
    const list = this.messages.get(m.convoId);
    const i = list ? list.indexOf(m) : -1;
    m.sentAt = sentAt;
    if (!list || i < 0) return;
    list.splice(i, 1);
    this.insertMessage(m);
  }

  /** @internal a conversation's picture, from its bytes (a community's room image), or none */
  async setConvoPicture(convoId: string, pic: { url: string; data: Uint8Array } | null) {
    const c = this.convos.get(convoId);
    if (!c) return;
    if (pic) {
      await this.vault.putBytes(`avatar:${convoId}`, pic.data);
      c.avatar = { url: pic.url, key: new Uint8Array(0), localId: `avatar:${convoId}`, contentType: sniffMime(pic.data, 'image/webp'), state: 'ready' };
    } else {
      c.avatar = undefined;
      await this.vault.delete(`avatar:${convoId}`).catch(() => undefined);
    }
    this.markDirty('convos');
    this.emit();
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

  /** session-desktop isTrustedForAttachmentDownload: groups, communities, ourselves, and 1:1 chats set to "Auto Download" */
  isTrustedForDownload(convoId: string): boolean {
    if (isGroupId(convoId) || isCommunityId(convoId) || convoId === this.sessionId) return true;
    return !!this.convos.get(convoId)?.autoDownload;
  }

  private shouldAutoDownload(c: Conversation, msg: Message) {
    return msg.outgoing || this.isTrustedForDownload(c.id);
  }

  private maybeNotify(c: Conversation, msg: Message) {
    if (this.restoring || !this.settings.notifications || !this.hooks.notify) return;
    const account = { id: this.sessionId, name: this.account.displayName };
    if (this.hooks.isVisible?.() && this.openConvo === c.id) return;
    if (!c.approved && !isGroupId(c.id)) {
      // session-desktop: only the first message request is announced, without saying who sent it
      const requests = this.requestList();
      const first = (this.messages.get(c.id) ?? []).filter(x => !x.outgoing && x.kind === 'visible').length === 1;
      if (requests.length === 1 && requests[0].id === c.id && first) {
        this.hooks.notify({ title: 'Session', body: 'You have a new message request', convoId: c.id, account, private: this.settings.notificationContent === 'none' });
      }
      return;
    }
    // session-desktop notify(): muted, or only mentions of us and answers to us
    if (c.notify === 'disabled') return;
    if (c.notify === 'mentions_only' && !this.mentionsUs(msg)) return;
    // session-desktop util/notifications.ts: "Name and Content", "Name Only", "No Name or Content"
    const level = this.settings.notificationContent;
    const name = this.displayName(c.id);
    if (level === 'none') return this.hooks.notify({ title: 'Session', body: 'New Message', convoId: c.id, account, private: true });
    if (level === 'name') return this.hooks.notify({ title: 'New Message', body: `From: ${name}`, convoId: c.id, account });
    const a = msg.attachments[0];
    let text = (msg.body && this.withMentionNames(markdownToPlain(msg.body))) || (a ? (a.flags === 1 ? 'Voice message' : a.contentType.startsWith('image/') ? 'Image' : a.contentType.startsWith('video/') ? 'Video' : a.contentType.startsWith('audio/') ? 'Audio' : 'Attachment') : '');
    if (isGroupId(c.id) || isCommunityId(c.id)) text = `${this.authorName(msg.author)}: ${text}`;
    this.hooks.notify({ title: name, body: text, convoId: c.id, account });
  }

  /** set by the UI: the conversation currently on screen */
  openConvo: string | null = null;

  private applyReaction(convoId: string, reactor: string, r: SessionProtos.DataMessage.IReaction) {
    if (!r.emoji) return;
    const target = this.findMessage(convoId, r.author ?? '', num(r.id));
    if (!target) {
      // when signing in, a reaction can come (from another node of the swarm) before its message
      this.pendingReactions.push({ convoId, reactor, r, at: Date.now() });
      if (this.pendingReactions.length > 200) this.pendingReactions.shift();
      return;
    }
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
  markDeleted(m: Message, locally = false) {
    m.deleted = true;
    m.deletedLocally = locally || undefined;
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
      const community = !!msg && isCommunityId(msg.convoId);
      if (!msg || !att || att.local || !att.url || (!att.key && !community)) return;
      att.state = 'downloading';
      att.error = undefined;
      this.emit();
      try {
        let data: Uint8Array;
        if (community) {
          // files of communities are not encrypted (they are public)
          data = await this.communities.downloadFile(msg.convoId, att.url, att.size || null);
        } else {
          const enc = await downloadFromFileServer(this.net, att.url);
          const parsed = parseFileUrl(att.url);
          if (att.key!.length === 32 || parsed?.deterministic) {
            data = attachmentDecrypt(enc, att.key!);
          } else {
            data = await legacyDecryptAttachment(enc, att.key!, att.digest ?? null);
          }
          data = unpadToSize(data, att.size || null);
        }
        await this.vault.putBytes(`att:${att.id}`, data);
        att.local = true;
        att.state = 'ready';
        if (!att.size) att.size = data.length;
      } catch (e) {
        att.state = e instanceof FileNotFoundError || e instanceof CommunityFileGoneError ? 'expired' : 'failed';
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
    // session-desktop: only in 1:1 chats, never for message requests or blocked contacts
    if (!msg || msg.outgoing || msg.convoId === this.sessionId || !isSessionId(msg.convoId)) return;
    if (this.isIncomingRequest(msg.convoId) || this.convos.get(msg.convoId)?.blocked) return;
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

  /**
   * Opens a 1:1 conversation with an Account ID (session-desktop OverlayMessage): it becomes active,
   * but is only approved (and listed) once we send a message.
   */
  startConversation(sessionId: string): Conversation {
    const id = sessionId.trim().toLowerCase();
    if (!isSessionId(id)) throw new Error('Invalid Account ID');
    const c = this.getOrCreateConvo(id);
    if (!c.active || c.hidden) {
      if (!c.active) c.lastActivity = Date.now();
      c.active = true;
      c.hidden = false;
      this.touchConvo(c);
      this.emit();
    }
    return c;
  }

  async sendMessage(
    convoId: string,
    opts: { body?: string; files?: Array<OutgoingFile>; quote?: { id: number; author: string } | null; communityInvite?: { url: string; name: string } }
  ): Promise<Message> {
    const invite = opts.communityInvite;
    const body = invite ? '' : (opts.body ?? '').trim();
    const files = invite ? [] : (opts.files ?? []);
    if (!body && !files.length && !invite) throw new Error('Nothing to send');
    if (invite && !isSessionId(convoId)) throw new Error('Community invitations are sent to people');
    if (body.length > 2000) throw new Error('Messages are limited to 2000 characters');
    const c = this.getOrCreateConvo(convoId);
    if (c.blocked) throw new Error('Unblock this contact to send a message');
    if (isCommunityId(convoId)) {
      const r = this.communities.get(convoId);
      if (!r) throw new Error('You are not a member of this community');
      if (!r.write) throw new Error("You don't have write permissions in this community");
      if (files.length && !r.upload) throw new Error('You cannot send attachments in this community');
    } else if (isBlindedId(convoId)) {
      if (!c.blindedServer) throw new Error('This conversation has no community server');
      if (!this.communities.takesRequests(convoId)) throw new Error(`${this.displayName(convoId)} has message requests from Community conversations turned off, so you cannot send them a message.`);
      if (files.length) throw new Error('You cannot send attachments until your Message Request is accepted');
    } else if (isGroupId(convoId)) {
      const g = this.groups.get(convoId);
      if (!g) throw new Error('Unknown group');
      if (g.kicked || g.destroyed) throw new Error('You can no longer send messages to this group');
      // "Sending a message to this group will automatically accept the group invite."
      if (g.invitePending) await this.groups.acceptInvite(convoId);
    } else if (files.length && !this.canSendAttachments(convoId)) {
      throw new Error(
        files.some(f => f.voice)
          ? 'You cannot send voice messages until your Message Request is accepted'
          : 'You cannot send attachments until your Message Request is accepted'
      );
    }
    const sentAt = await this.networkNow();
    // replying to a message request accepts it (session-desktop handleAcceptConversationRequestWithoutConfirm)
    const acceptsRequest = isSessionId(convoId) && convoId !== this.sessionId && !c.approved && c.approvedMe;
    const msg: Message = {
      id: uuid(),
      convoId,
      author: this.meIn(convoId),
      outgoing: true,
      sentAt,
      receivedAt: Date.now(),
      kind: invite ? 'community-invite' : 'visible',
      body: body || undefined,
      attachments: [],
      quote: invite ? undefined : (opts.quote ?? undefined),
      invite: invite ? { name: invite.name, url: invite.url } : undefined,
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
    if (acceptsRequest) this.addSystemMessage(convoId, this.sessionId, sentAt - 100, 'request-accepted');
    c.approved = true;
    c.active = true;
    c.hidden = false;
    c.markedUnread = false;
    c.lastActivity = sentAt;
    c.lastReadTs = Math.max(c.lastReadTs, sentAt);
    c.unread = 0;
    this.insertMessage(msg);
    this.touchConvo(c);
    this.emit();
    if (isCommunityId(convoId)) void this.dispatchCommunity(msg);
    else if (isBlindedId(convoId)) void this.dispatchBlinded(msg);
    else void this.dispatch(msg, acceptsRequest);
    return msg;
  }

  /**
   * Invites people to a community (session-desktop submitForOpenGroup): to each, a message with the
   * community's full URL and name.
   */
  async inviteToCommunity(roomId: string, people: Array<string>) {
    const url = this.communities.url(roomId);
    if (!url) throw new Error('You are not a member of this community');
    const name = this.displayName(roomId);
    for (const id of people) {
      if (!isSessionId(id) || id === this.sessionId || this.convos.get(id)?.blocked) continue;
      await this.sendMessage(id, { communityInvite: { url, name } });
    }
  }

  async resend(messageId: string) {
    const msg = this.findMessageById(messageId);
    if (!msg || !msg.outgoing || msg.status !== 'failed') return;
    msg.status = 'sending';
    msg.error = undefined;
    this.emit();
    if (isCommunityId(msg.convoId)) await this.dispatchCommunity(msg);
    else if (isBlindedId(msg.convoId)) await this.dispatchBlinded(msg);
    else await this.dispatch(msg, false);
  }

  /** to someone by their blinded ID: through the inbox of their community's server (session-desktop sendBlindedMessageRequest) */
  private async dispatchBlinded(msg: Message) {
    const c = this.convos.get(msg.convoId);
    try {
      if (!c?.blindedServer) throw new Error('This conversation has no community server');
      const content = M.visibleMessage({
        sentAt: msg.sentAt,
        body: msg.body,
        quote: msg.quote,
        profile: this.outgoingProfile(),
        expiration: { mode: 'off', seconds: 0 },
        blocksCommunityMessageRequests: !this.settings.communityMessageRequests,
        communityInvite: msg.kind === 'community-invite' && msg.invite?.url ? { url: msg.invite.url, name: msg.invite.name } : null,
      });
      const r = await this.communities.sendToBlinded(c.blindedServer, msg.convoId, content, msg.sentAt);
      msg.serverId = r.id;
      msg.status = 'sent';
      // (the recipient sees the server's time)
      this.moveMessage(msg, r.posted);
    } catch (e) {
      msg.status = 'failed';
      msg.error = (e as Error).message;
    }
    this.touchMessages(msg.convoId);
    this.emit();
  }

  /** a post to a community: its files are uploaded to the room, then it is posted (session-desktop sendToOpenGroupV2) */
  private async dispatchCommunity(msg: Message) {
    try {
      await this.communities.send(msg);
    } catch (e) {
      msg.status = 'failed';
      msg.error = (e as Error).message;
      for (const a of msg.attachments) if (a.state === 'uploading') a.state = 'failed';
    }
    this.touchMessages(msg.convoId);
    this.emit();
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

  private async dispatch(msg: Message, sendApproval: boolean) {
    const c = this.convos.get(msg.convoId)!;
    const isNts = msg.convoId === this.sessionId;
    try {
      const pointers = await this.uploadAttachments(msg);
      this.touchMessages(msg.convoId);
      const expiration = { mode: msg.expirationMode ?? 'off', seconds: msg.expirationSeconds ?? 0 } as { mode: ExpirationMode; seconds: number };
      const ttl = this.ttlFor(expiration.mode, expiration.seconds);
      const communityInvite = msg.kind === 'community-invite' && msg.invite?.url ? { url: msg.invite.url, name: msg.invite.name } : null;
      if (isGroupId(msg.convoId)) {
        const content = M.visibleMessage({
          sentAt: msg.sentAt,
          body: msg.body,
          attachments: pointers,
          quote: msg.quote,
          profile: this.outgoingProfile(),
          expiration,
          communityInvite,
        });
        msg.hash = await this.groups.sendContent(msg.convoId, content, msg.sentAt, ttl);
        msg.status = 'sent';
        this.touchMessages(msg.convoId);
        this.emit();
        return;
      }
      if (!isNts && sendApproval) {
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
        communityInvite,
      });
      if (!isNts) {
        const content = M.visibleMessage({
          sentAt: msg.sentAt,
          body: msg.body,
          attachments: pointers,
          quote: msg.quote,
          profile: this.outgoingProfile(),
          expiration,
          communityInvite,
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

  /** Accept a message request (session-desktop handleAcceptConversationRequestWithoutConfirm). */
  async acceptRequest(convoId: string) {
    if (isGroupId(convoId)) {
      await this.groups.acceptInvite(convoId);
      return;
    }
    const c = this.convos.get(convoId);
    if (!c || c.approved || !isSessionId(convoId) || convoId === this.sessionId) return;
    // approvedMe is not set here: we do not know whether they wrote to us
    const theyApprovedUs = c.approvedMe;
    c.approved = true;
    c.active = true;
    c.hidden = false;
    this.touchConvo(c);
    this.emit();
    if (!theyApprovedUs) return;
    const sentAt = await this.networkNow();
    this.addSystemMessage(convoId, this.sessionId, sentAt, 'request-accepted');
    this.emit();
    await this.sendRequestResponse(c, sentAt);
  }

  /**
   * Delete (decline) a message request, optionally blocking the sender (session-desktop
   * declineConversationWithoutConfirm). Nothing is sent to them. The request is also removed from
   * our swarm, so our other devices and a later sign-in do not show it again.
   */
  async declineRequest(convoId: string, block = false): Promise<void> {
    const c = this.convos.get(convoId);
    if (!c) return;
    if (isGroupId(convoId)) {
      // blocking a group invite blocks the person who sent it
      const inviter = this.groups.get(convoId)?.invitedBy;
      if (block && inviter) this.setBlocked(inviter, true);
      await this.groups.declineInvite(convoId);
      return;
    }
    const hashes = this.swarmHashesOf(convoId);
    this.clearMessagesLocal(convoId);
    c.hidden = true;
    c.markedUnread = false;
    if (block) c.blocked = true;
    this.touchConvo(c);
    this.emit();
    await this.removeFromOurSwarm(hashes);
  }

  /** "Clear All" message requests and group invites. */
  async clearAllRequests(): Promise<void> {
    await Promise.allSettled(this.requestList().map(c => this.declineRequest(c.id)));
  }

  /** hashes in our own swarm of the messages of a 1:1 conversation (theirs, and our synced copies) */
  private swarmHashesOf(convoId: string): Array<string> {
    if (!isSessionId(convoId)) return [];
    return (this.messages.get(convoId) ?? []).map(m => m.hash).filter((h): h is string => !!h);
  }

  private async removeFromOurSwarm(hashes: Array<string>) {
    for (let i = 0; i < hashes.length; i += 100) {
      const chunk = hashes.slice(i, i + 100);
      await this.net
        .swarmBatch(this.sessionId, () => [deleteHashesRequest(this.id, chunk)])
        .catch(e => this.log('warn', `could not remove messages from the swarm: ${e.message}`));
    }
  }

  /** Hide Note to Self from the conversation list (it comes back when it is used). */
  setHidden(convoId: string, hidden: boolean) {
    const c = this.convos.get(convoId);
    if (!c || c.hidden === hidden) return;
    c.hidden = hidden;
    this.touchConvo(c);
    this.emit();
  }

  /** Media can be sent once the other person accepted our request (session-desktop getSelectedCanAddAttachments). */
  canSendAttachments(convoId: string): boolean {
    const c = this.convos.get(convoId);
    if (!c || c.blocked) return false;
    if (isCommunityId(convoId)) {
      const r = this.communities.get(convoId);
      return !!r && r.write && r.upload;
    }
    if (isGroupId(convoId) || convoId === this.sessionId) return true;
    return c.approvedMe;
  }

  /** Messages can be posted (in communities: with the write permission of the room). */
  canWrite(convoId: string): boolean {
    if (isCommunityId(convoId)) return !!this.communities.get(convoId)?.write;
    // (someone of a community who takes no message requests)
    if (isBlindedId(convoId)) return this.communities.takesRequests(convoId);
    return true;
  }

  /** No reactions in message requests (session-desktop hasReactions); in communities if the server has them. */
  canReact(convoId: string): boolean {
    if (isCommunityId(convoId)) return this.communities.canReact(convoId);
    if (isGroupId(convoId) || convoId === this.sessionId) return true;
    return !!this.convos.get(convoId)?.approved;
  }

  /**
   * "Auto Download" for a 1:1 chat (session-desktop ClickToTrustSender / isTrustedForAttachmentDownload):
   * its media and files then download automatically; what is pending in the last 100 messages is fetched.
   */
  setAutoDownload(convoId: string, value: boolean) {
    const c = this.convos.get(convoId);
    if (!c) return;
    c.autoDownload = value;
    this.touchConvo(c);
    this.emit();
    if (!value) return;
    for (const m of (this.messages.get(convoId) ?? []).slice(-100)) {
      if (m.outgoing) continue;
      for (const a of m.attachments) if (!a.local && (a.state === 'pending' || a.state === 'failed')) void this.downloadAttachment(m.id, a.id);
    }
  }

  setMarkedUnread(convoId: string, value: boolean) {
    const c = this.convos.get(convoId);
    if (!c || !!c.markedUnread === value) return;
    c.markedUnread = value;
    this.touchConvo(c);
    this.emit();
  }

  /**
   * session-desktop shouldDropIncomingPrivateMessage: an old message for a conversation that a more
   * recent synced Contacts config no longer has (or has hidden) was deleted on another device.
   */
  private shouldDropPrivateMessage(convoId: string, sentAt: number): boolean {
    const nts = convoId === this.sessionId;
    const latest = this.configs.latestTs?.[nts ? NS.UserProfile : NS.Contacts];
    if (!latest || !sentAt || sentAt > latest - 2 * 60_000) return false;
    if (nts) return profileGet(this.userConfigs[2]).ntsPriority < 0;
    if (!isSessionId(convoId)) return false;
    const k = contactsGet(this.userConfigs[3], convoId);
    return !k || k.priority < 0;
  }

  setBlocked(convoId: string, blocked: boolean) {
    const c = this.getOrCreateConvo(convoId);
    c.blocked = blocked;
    this.touchConvo(c);
    this.emit();
  }

  setNickname(convoId: string, nickname: string) {
    const c = this.getOrCreateConvo(convoId);
    // libsession: at most 100 bytes
    c.nickname = new TextDecoder().decode(utf8Truncate(nickname.trim(), 100)).trim() || undefined;
    this.touchConvo(c);
    this.emit();
  }

  setPinned(convoId: string, pinned: boolean) {
    const c = this.getOrCreateConvo(convoId);
    c.priority = pinned ? 1 : 0;
    this.touchConvo(c);
    this.emit();
  }

  /** Leave Community (session-desktop deleteCommunity): its messages go, and it is removed from our other devices. */
  async leaveCommunity(convoId: string) {
    await this.communities.leave(convoId);
  }

  /** Delete Conversation (session-desktop delete1o1 justHidePrivate): hidden and emptied, the contact stays. */
  deleteConversation(convoId: string) {
    const c = this.convos.get(convoId);
    if (!c) return;
    if (isCommunityId(convoId)) {
      void this.leaveCommunity(convoId);
      return;
    }
    // (a chat with someone of a community, by their blinded ID: it goes entirely)
    if (isBlindedId(convoId)) {
      this.forgetConversation(convoId);
      return;
    }
    if (convoId !== this.sessionId) void this.removeFromOurSwarm(this.swarmHashesOf(convoId));
    this.clearMessagesLocal(convoId);
    c.hidden = convoId !== this.sessionId;
    c.markedUnread = false;
    this.touchConvo(c);
    this.emit();
  }

  /** Clear All Messages: removes the messages from this device only. */
  clearMessages(convoId: string) {
    if (!this.convos.get(convoId)) return;
    this.clearMessagesLocal(convoId);
    this.emit();
  }

  /** @internal */
  clearMessagesLocal(convoId: string) {
    for (const m of this.messages.get(convoId) ?? []) for (const a of m.attachments) void this.vault.delete(`att:${a.id}`).catch(() => undefined);
    this.messages.set(convoId, []);
    this.touchMessages(convoId);
    const c = this.convos.get(convoId);
    if (c) {
      c.unread = 0;
      this.touchConvo(c);
    }
  }

  /** Delete Contact: forgets them; future messages from them arrive as a message request. */
  deleteContact(convoId: string) {
    if (!isSessionId(convoId) || convoId === this.sessionId) return;
    void this.removeFromOurSwarm(this.swarmHashesOf(convoId));
    this.resetContact(convoId);
    // session-desktop removeContactFromWrapper (Contacts and ConvoInfoVolatile)
    this.withConfig(() => {
      const a = contactsErase(this.userConfigs[3], convoId);
      const b = volatileErase1o1(this.userConfigs[4], convoId);
      return a || b;
    });
    this.emit();
  }

  private resetContact(convoId: string) {
    const c = this.convos.get(convoId);
    if (!c) return;
    this.clearMessagesLocal(convoId);
    Object.assign(c, {
      approved: false,
      approvedMe: false,
      nickname: undefined,
      active: false,
      blocked: false,
      hidden: false,
      priority: 0,
      unread: 0,
      markedUnread: false,
      autoDownload: false,
      expirationMode: 'off',
      expirationSeconds: 0,
    } satisfies Partial<Conversation>);
    this.touchConvo(c);
  }

  /**
   * "Delete on this device only" (session-desktop markDeletedThisDevice): the message stays as
   * "This message was deleted on this device"; deleting that (or a control message) removes it.
   */
  deleteForMe(messageId: string) {
    const msg = this.findMessageById(messageId);
    if (!msg) return;
    if (msg.deleted || msg.kind !== 'visible') {
      for (const a of msg.attachments) void this.vault.delete(`att:${a.id}`).catch(() => undefined);
      this.messages.set(msg.convoId, (this.messages.get(msg.convoId) ?? []).filter(m => m.id !== messageId));
    } else this.markDeleted(msg, true);
    this.touchMessages(msg.convoId);
    this.emit();
  }

  /** Deletes one of our messages for everyone (UnsendRequest), and our swarm copy. */
  canDeleteForEveryone(messageId: string): boolean {
    const msg = this.findMessageById(messageId);
    if (!msg || msg.deleted || (msg.kind !== 'visible' && msg.kind !== 'community-invite')) return false;
    if (isCommunityId(msg.convoId)) return this.communities.canDelete(msg);
    if (msg.kind !== 'visible') return false;
    if (isGroupId(msg.convoId)) return this.groups.canDeleteForEveryone(msg);
    return msg.outgoing;
  }

  async deleteForEveryone(messageId: string) {
    const msg = this.findMessageById(messageId);
    if (msg && isCommunityId(msg.convoId)) {
      await this.communities.deleteMessage(msg);
      return;
    }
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
    if (isCommunityId(msg.convoId)) {
      if (!this.canReact(msg.convoId)) throw new Error('This community does not have reactions');
      if (this.reactionRateLimited()) throw new Error("Slow down! You've sent too many emoji reacts. Try again soon");
      const mine = (msg.reactions?.[emoji] ?? []).includes(this.meIn(msg.convoId));
      if (!mine) this.usedEmoji(emoji, true);
      await this.communities.react(msg, emoji, mine);
      return;
    }
    if (!this.canReact(msg.convoId)) throw new Error('Accept the message request to react to messages');
    if (this.reactionRateLimited()) throw new Error("Slow down! You've sent too many emoji reacts. Try again soon");
    const mine = (msg.reactions?.[emoji] ?? []).includes(this.sessionId);
    if (!mine) this.usedEmoji(emoji, true);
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

  private reactionTimes: Array<number> = [];

  /** session-desktop Reactions.hitRateLimit: at most 20 reactions a minute */
  private reactionRateLimited(): boolean {
    const now = Date.now();
    this.reactionTimes = this.reactionTimes.filter(t => now - t < 60_000);
    if (this.reactionTimes.length >= 20) return true;
    this.reactionTimes.push(now);
    return false;
  }

  /**
   * An emoji was used: it goes first in the emoji picker, and for a reaction also in the reactions
   * offered first (session-desktop updateRecentReactions: the last 6).
   */
  usedEmoji(emoji: string, reaction = false) {
    const recent = (list: Array<string>, limit: number) => [emoji, ...list.filter(x => x !== emoji)].slice(0, limit);
    const patch: Partial<Settings> = { recentEmojis: recent(this.settings.recentEmojis, 36) };
    if (reaction) patch.recentReactions = recent(this.settings.recentReactions, DEFAULT_RECENT_REACTIONS.length);
    this.updateSettings(patch);
  }

  /** Which disappearing modes a conversation supports (same rules as session-desktop). */
  expirationModes(convoId: string): Array<ExpirationMode> {
    if (isCommunityId(convoId) || isBlindedId(convoId)) return ['off'];
    if (isGroupId(convoId) || convoId === this.sessionId) return ['off', 'deleteAfterSend'];
    return ['off', 'deleteAfterRead', 'deleteAfterSend'];
  }

  canChangeExpiration(convoId: string): boolean {
    // (communities, and chats through their inboxes, have no disappearing messages)
    if (isCommunityId(convoId) || isBlindedId(convoId)) return false;
    if (isGroupId(convoId)) return this.groups.isAdmin(convoId) && !this.isIncomingRequest(convoId);
    // session-desktop setDisappearingMessagesByConvoId: not while a message request is pending
    if (this.convos.get(convoId)?.blocked) return false;
    return !this.isIncomingRequest(convoId) && !this.isOutgoingRequest(convoId);
  }

  async setExpiration(convoId: string, mode: ExpirationMode, seconds: number) {
    if (isCommunityId(convoId)) throw new Error('Communities do not have disappearing messages');
    if (!this.expirationModes(convoId).includes(mode)) throw new Error('This conversation does not support that disappearing mode');
    if (!isGroupId(convoId) && !this.canChangeExpiration(convoId)) throw new Error('Disappearing messages can be set once the message request is accepted');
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
      if (isSessionId(t)) this.startConversation(t);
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
    if (latest !== c.lastReadTs || c.unread || c.markedUnread) {
      c.lastReadTs = latest;
      c.unread = 0;
      c.markedUnread = false;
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
    if (toReceipt.length && this.settings.readReceipts && !this.isIncomingRequest(convoId) && !c.blocked && convoId !== this.sessionId && isSessionId(convoId) && !this.restoring) {
      void (async () => {
        const sentAt = await this.networkNow();
        await this.storeTo(convoId, encodeFor1o1(M.readReceipt(sentAt, toReceipt), this.id, sentAt, convoId), TTL.CONTENT);
      })().catch(e => this.log('warn', `read receipt failed: ${e.message}`));
    }
  }

  /** Called by the composer on input; throttled typing indicators (only if enabled). */
  userTyping(convoId: string, typing: boolean) {
    if (!this.settings.typingIndicators || convoId === this.sessionId || !isSessionId(convoId)) return;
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

  // ===================================================================== duress, accounts in one browser

  /** @internal messages sent before this are ignored (after a duress "delete chats") */
  get ignoreBefore(): number {
    return this.poll.ignoreBefore ?? 0;
  }

  /**
   * Duress "delete chats": every chat is deleted here like "Delete Conversation" (1:1 chats, message
   * requests and Note to Self are hidden, which syncs to our other devices; groups are emptied), and
   * the next poll deletes all messages in our swarm, so they cannot come back to any device.
   */
  async wipeAllChats(): Promise<void> {
    for (const c of [...this.convos.values()]) {
      this.clearMessagesLocal(c.id);
      c.draft = undefined;
      c.markedUnread = false;
      if (!isGroupId(c.id) && !isCommunityId(c.id)) c.hidden = true;
      this.touchConvo(c);
    }
    this.typing.clear();
    this.poll.wipedAt = Date.now();
    this.poll.ignoreBefore = this.net.now();
    this.poll.deleteSwarm = 5;
    this.markDirty('poll');
    this.emit();
    await this.flush();
  }

  /**
   * Deletes the messages in namespace 0 of our swarm (to us, and our synced copies; not the configs)
   * from before the wipe. Messages that arrived after it are kept, however late this runs.
   */
  private async deleteSwarmMessages(): Promise<void> {
    const before = this.poll.ignoreBefore ?? this.net.now();
    const { results } = await this.net.swarmBatch(this.sessionId, () => [deleteBeforeRequest(this.id, NS.Default, before)]);
    const r = results[0];
    if (r?.code !== 200) throw new Error(`delete_before returned ${r?.code}`);
    const check = checkSwarmDeletion(this.sessionId, before, r.body);
    if (!check.confirmed) throw new Error('no service node confirmed the deletion');
    if (check.failed && (this.poll.deleteSwarm ?? 0) > 1) {
      // the nodes that missed it would still hand out the messages: again with the next poll
      this.poll.deleteSwarm = (this.poll.deleteSwarm ?? 1) - 1;
      this.markDirty('poll');
      this.log('warn', `${check.failed} service node(s) did not confirm the deletion, trying again`);
      return;
    }
    delete this.poll.deleteSwarm;
    this.markDirty('poll');
    this.log('info', `deleted ${check.deleted} message(s) from our swarm`);
  }

  /** @internal every vault record this account can have (to remove it from this browser) */
  recordKeys(): Array<string> {
    const keys = new Set(['account', 'settings', 'convos', 'net', 'poll', 'configs', 'groups', 'communities', 'community-profiles', 'avatar:me']);
    for (const k of this.communities.recordKeys()) keys.add(k);
    for (const id of new Set([...this.convos.keys(), ...this.messages.keys()])) {
      keys.add(`msgs:${id}`);
      keys.add(`avatar:${id}`);
    }
    for (const msgs of this.messages.values()) for (const m of msgs) for (const a of m.attachments) keys.add(`att:${a.id}`);
    return [...keys];
  }

  /** @internal forgets this client without writing anything more (its records were deleted) */
  discard() {
    this.stopped = true;
    this.communities.stop();
    for (const t of [this.pollTimer, this.flushTimer, this.pushTimer, this.configSyncTimer]) if (t) clearTimeout(t);
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.dirty.clear();
    this.vault.lock();
    this.id.seed.fill(0);
    this.id.edSk.fill(0);
    this.id.xSk.fill(0);
  }

  // Chats that only exist in this browser: the made-up chats of a duress decoy account. They are
  // stored exactly like received and sent ones; nothing is sent to anyone.

  /** @internal a contact with a new random Account ID */
  addLocalContact(name: string): string {
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Enter a name');
    const other = identityFromSeed(randomBytes(32));
    other.seed.fill(0);
    other.edSk.fill(0);
    other.xSk.fill(0);
    const now = Date.now();
    const c = this.getOrCreateConvo(other.sessionId);
    Object.assign(c, {
      name: new TextDecoder().decode(utf8Truncate(trimmed, 100)),
      profileUpdatedAt: Math.floor(now / 1000),
      approved: true,
      approvedMe: true,
      active: true,
      lastActivity: now,
      lastReadTs: now,
    } satisfies Partial<Conversation>);
    this.touchConvo(c);
    this.emit();
    return c.id;
  }

  /** @internal */
  renameLocalContact(convoId: string, name: string) {
    const c = this.convos.get(convoId);
    const trimmed = name.trim();
    if (!c || !trimmed) return;
    c.name = new TextDecoder().decode(utf8Truncate(trimmed, 100));
    c.profileUpdatedAt = Math.max(c.profileUpdatedAt, Math.floor(Date.now() / 1000));
    this.touchConvo(c);
    this.emit();
  }

  /** @internal a message as if it had been sent or received at `sentAt` */
  addLocalMessage(convoId: string, m: { outgoing: boolean; body: string; sentAt: number }): Message {
    const c = this.convos.get(convoId);
    if (!c || !isSessionId(convoId)) throw new Error('Unknown conversation');
    const body = m.body.trim();
    if (!body) throw new Error('Nothing to add');
    if (body.length > 2000) throw new Error('Messages are limited to 2000 characters');
    const sentAt = Math.floor(Math.min(m.sentAt, Date.now()));
    const jitter = new DataView(randomBytes(2).buffer).getUint16(0) % 2500;
    const msg: Message = {
      id: uuid(),
      convoId,
      author: m.outgoing ? this.sessionId : convoId,
      outgoing: m.outgoing,
      sentAt,
      receivedAt: m.outgoing ? sentAt : sentAt + 400 + jitter,
      kind: 'visible',
      body,
      attachments: [],
      status: m.outgoing ? 'sent' : undefined,
      // like the storage server's message hashes (unpadded base64 of 32 bytes)
      hash: toBase64(randomBytes(32)).replace(/=+$/, ''),
    };
    this.insertMessage(msg);
    this.refreshLocalConvo(c);
    this.emit();
    return msg;
  }

  /** @internal removes a message entirely */
  removeMessage(messageId: string) {
    const msg = this.findMessageById(messageId);
    if (!msg) return;
    for (const a of msg.attachments) void this.vault.delete(`att:${a.id}`).catch(() => undefined);
    this.messages.set(msg.convoId, (this.messages.get(msg.convoId) ?? []).filter(m => m.id !== messageId));
    this.touchMessages(msg.convoId);
    const c = this.convos.get(msg.convoId);
    if (c) this.refreshLocalConvo(c);
    this.emit();
  }

  /** @internal removes a 1:1 conversation and the contact entirely (or a community's conversation, once left) */
  forgetConversation(convoId: string) {
    if (isCommunityId(convoId) || isBlindedId(convoId)) {
      for (const m of this.messages.get(convoId) ?? []) for (const a of m.attachments) void this.vault.delete(`att:${a.id}`).catch(() => undefined);
      this.convos.delete(convoId);
      this.messages.delete(convoId);
      this.touchMessages(convoId);
      this.markDirty('convos');
      void this.vault.delete(`avatar:${convoId}`).catch(() => undefined);
      if (this.openConvo === convoId) this.openConvo = null;
      this.emit();
      return;
    }
    if (!isSessionId(convoId) || convoId === this.sessionId || !this.convos.has(convoId)) return;
    for (const m of this.messages.get(convoId) ?? []) for (const a of m.attachments) void this.vault.delete(`att:${a.id}`).catch(() => undefined);
    this.convos.delete(convoId);
    this.messages.delete(convoId);
    this.touchMessages(convoId);
    this.markDirty('convos');
    void this.vault.delete(`avatar:${convoId}`).catch(() => undefined);
    this.withConfig(() => {
      const a = contactsErase(this.userConfigs[3], convoId);
      const b = volatileErase1o1(this.userConfigs[4], convoId);
      return a || b;
    });
    this.emit();
  }

  private refreshLocalConvo(c: Conversation) {
    const msgs = this.messages.get(c.id) ?? [];
    if (msgs.length) {
      const first = msgs[0].sentAt;
      const last = msgs[msgs.length - 1].sentAt;
      c.createdAt = Math.min(c.createdAt, first);
      c.lastActivity = last;
      c.lastReadTs = Math.max(c.lastReadTs, last);
      const lastIn = [...msgs].reverse().find(m => !m.outgoing);
      if (lastIn) c.profileUpdatedAt = Math.max(c.profileUpdatedAt, Math.floor(lastIn.sentAt / 1000));
    }
    c.unread = 0;
    c.active = true;
    c.hidden = false;
    this.touchConvo(c);
  }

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
