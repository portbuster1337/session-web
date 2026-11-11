// Groups v2 ("03" closed groups) in the client, mirroring session-desktop's behaviour
// (ts/receiver/groupv2/handleGroupV2Message.ts, swarmPolling.ts, metaGroups.ts, GroupSync/Invite jobs).
import { fromBase64, fromHex, randomBytes, toBase64, toHex, utf8, concat } from '../core/bytes';
import type { BtDict } from '../core/bt';
import {
  GROUP_NS,
  KICKED_DOMAIN,
  buildRekey,
  decodeGroupEnvelope,
  decryptForMultipleSimple,
  edToX,
  encodeForGroup,
  encryptForMultipleSimple,
  groupPkFromId,
  groupSkFromSeed,
  incrementConfig,
  isGroupId,
  keysNewestFirst,
  makeSubaccount,
  mergeKeys,
  openGroupConfig,
  parseConfigMessage,
  parseKeysMessage,
  readGroupInfo,
  readGroupMembers,
  removeGroupMember,
  sealGroupConfig,
  selectConfig,
  setInfoField,
  subaccountSign,
  subaccountToken,
  verifySubaccount,
  writeGroupMember,
  type ConfigMessage,
  type GroupInfo,
  type GroupKey,
  type GroupMember,
} from '../core/groups';
import { encodeFor1o1 } from '../core/protocol';
import { SessionProtos, num } from '../core/proto';
import { sodium } from '../core/sodium';
import { deleteHashesRequest, maxSizeMap, TTL, type RetrievedMessage } from '../core/net/swarmApi';
import type { Snode } from '../core/net/types';
import { AttachmentDomain, attachmentEncrypt } from '../core/attachments';
import { uploadToFileServer } from '../core/net/fileServer';
import type { SessionClient } from './client';
import {
  userGroupsGet,
  userGroupsMarkDestroyed,
  userGroupsMarkInvited,
  userGroupsMarkKicked,
  userGroupsSet,
  type GroupEntry,
} from '../core/userConfigs';
import type { Message } from './types';

export type GroupState = {
  id: string;
  name?: string;
  adminSeed?: Uint8Array;
  authData?: Uint8Array;
  keys: Array<GroupKey>;
  seenKeyHashes: Array<string>;
  /** encrypted config messages kept so they can be (re)read once keys are known */
  rawInfo: Array<{ hash: string; data: string; exp: number }>;
  rawMembers: Array<{ hash: string; data: string; exp: number }>;
  /** decrypted, signature-verified, currently selected configs */
  infoCfg?: Uint8Array;
  membersCfg?: Uint8Array;
  members: Array<GroupMember>;
  info?: Omit<GroupInfo, 'avatarKey'> & { avatarKey?: Uint8Array };
  invitePending: boolean;
  invitedBy?: string;
  /** swarm hash of the invite message (removed from our swarm when the invite is deleted) */
  inviteHash?: string;
  inviteResponseSent: boolean;
  kicked: boolean;
  destroyed: boolean;
  joinedAt: number;
  lastHashes: Record<string, string>;
  seen: Array<[string, number]>;
};

const GROUP_POLL_NAMESPACES = [GROUP_NS.RevokedRetrievable, GROUP_NS.Messages, GROUP_NS.Info, GROUP_NS.Members, GROUP_NS.Keys];

type Req = { method: string; params: Record<string, unknown> };

function sigString(method: string, ns: number, ts: number) {
  return `${method}${ns === 0 ? '' : ns}${ts}`;
}

export class GroupManager {
  groups = new Map<string, GroupState>();
  private polling = new Set<string>();

  constructor(private readonly c: SessionClient) {}

  // -------------------------------------------------------------------- persistence

  load(list: Array<GroupState> | undefined) {
    for (const g of list ?? []) {
      g.seen ??= [];
      g.rawInfo ??= [];
      g.rawMembers ??= [];
      g.seenKeyHashes ??= [];
      g.members ??= [];
      this.groups.set(g.id, g);
    }
  }

  export(): Array<GroupState> {
    return [...this.groups.values()];
  }

  private dirty() {
    this.c.markDirty('groups');
  }

  get(id: string) {
    return this.groups.get(id);
  }

  isAdmin(id: string) {
    return !!this.groups.get(id)?.adminSeed;
  }

  // -------------------------------------------------------------------- auth

  private groupSk(g: GroupState): Uint8Array | null {
    return g.adminSeed ? groupSkFromSeed(g.adminSeed) : null;
  }

  private authParams(g: GroupState, method: string, ns: number, ts: number): Record<string, unknown> {
    const toSign = sigString(method, ns, ts);
    const sk = this.groupSk(g);
    if (sk) {
      return { pubkey: g.id, timestamp: ts, signature: toBase64(sodium().crypto_sign_detached(utf8(toSign), sk)) };
    }
    if (!g.authData) throw new Error('no credentials for this group');
    const r = subaccountSign(this.c.id, g.authData, utf8(toSign));
    return { pubkey: g.id, timestamp: ts, signature: r.signature, subaccount: r.subaccount, subaccount_sig: r.subaccount_sig };
  }

  private storeReq(g: GroupState, ns: number, data: Uint8Array, ttl: number): Req {
    const ts = this.c.net.now();
    return { method: 'store', params: { namespace: ns, ttl, data: toBase64(data), ...this.authParams(g, 'store', ns, ts) } };
  }

  private async groupBatch(g: GroupState, build: (n: Snode) => Array<Req>) {
    const { results } = await this.c.net.swarmBatch(g.id, build);
    return results;
  }

  // -------------------------------------------------------------------- invites (1o1 messages)

  /** GroupUpdateMessage received in a 1o1 conversation (invites, promotions). */
  async handleDirectGroupUpdate(sender: string, sentAt: number, gum: SessionProtos.IGroupUpdateMessage, dm: SessionProtos.DataMessage, hash: string) {
    if (gum.inviteMessage) return this.handleInvite(sender, sentAt, gum.inviteMessage, dm, hash);
    if (gum.promoteMessage) return this.handlePromote(sender, gum.promoteMessage);
  }

  private async handleInvite(sender: string, sentAt: number, inv: SessionProtos.IGroupUpdateInviteMessage, dm: SessionProtos.DataMessage, hash: string) {
    const groupId = inv.groupSessionId ?? '';
    if (!isGroupId(groupId) || sender === this.c.sessionId) return;
    if (this.c.convos.get(sender)?.blocked) return;
    const s = sodium();
    const sigOk =
      !!inv.adminSignature &&
      s.crypto_sign_verify_detached(inv.adminSignature, utf8(`INVITE${this.c.sessionId}${sentAt}`), groupPkFromId(groupId));
    if (!sigOk) {
      this.c.log('warn', 'dropping group invite with an invalid admin signature');
      return;
    }
    const auth = inv.memberAuthData?.length === 100 ? inv.memberAuthData.slice() : null;
    if (!auth || !verifySubaccount(groupId, this.c.id, auth)) {
      this.c.log('warn', 'group invite has invalid member auth data');
      return;
    }
    this.c.applyIncomingProfile(sender, dm.profile, dm.profileKey);
    const inviterApproved = !!this.c.convos.get(sender)?.approved;
    let g = this.groups.get(groupId);
    const wasKicked = !!g?.kicked;
    if (!g) {
      g = this.newGroup(groupId);
      g.invitePending = !inviterApproved;
      this.groups.set(groupId, g);
    } else if (wasKicked) {
      g.kicked = false;
      g.invitePending = !inviterApproved;
      this.c.messages.set(groupId, []);
    }
    g.authData = auth;
    g.name = inv.name || g.name;
    g.invitedBy = sender;
    g.inviteHash = hash;
    const invitePending = g.invitePending;
    this.c.configGroups(cfg => {
      const isNew = !userGroupsGet(cfg, groupId);
      const a = userGroupsSet(cfg, {
        id: groupId,
        name: inv.name || null,
        authData: auth,
        invitePending,
        ...(isNew ? { joinedSeconds: Math.floor(this.c.net.now() / 1000), priority: 0 } : {}),
      });
      const b = userGroupsMarkInvited(cfg, groupId);
      return a || b;
    });
    const convo = this.c.getOrCreateConvo(groupId);
    convo.type = 'group';
    convo.name = g.info?.name ?? inv.name ?? convo.name;
    convo.approved = !g.invitePending;
    convo.approvedMe = true;
    convo.hidden = false;
    convo.active = true;
    // like session-desktop, so the invite shows in the "Message Requests" banner
    convo.markedUnread = true;
    convo.lastActivity = Math.max(convo.lastActivity, sentAt);
    this.c.touchConvo(convo);
    // like session-desktop no message is added: the pending invite is shown by the conversation itself
    this.dirty();
    this.c.emit();
    if (!g.invitePending) void this.pollGroup(groupId).catch(e => this.c.log('warn', `group poll: ${e.message}`));
  }

  private handlePromote(sender: string, p: SessionProtos.IGroupUpdatePromoteMessage) {
    const seed = p.groupIdentitySeed;
    if (!seed || seed.length !== 32) return;
    const kp = sodium().crypto_sign_seed_keypair(seed);
    const groupId = `03${toHex(kp.publicKey)}`;
    let g = this.groups.get(groupId);
    if (!g) {
      g = this.newGroup(groupId);
      g.invitePending = !this.c.convos.get(sender)?.approved;
      this.groups.set(groupId, g);
    }
    g.adminSeed = seed.slice();
    g.name = p.name || g.name;
    const invitePending = g.invitePending;
    this.c.configGroups(cfg => {
      const isNew = !userGroupsGet(cfg, groupId);
      return userGroupsSet(cfg, {
        id: groupId,
        name: p.name || null,
        secretKey: kp.privateKey,
        invitePending,
        ...(isNew ? { joinedSeconds: Math.floor(this.c.net.now() / 1000), priority: 0 } : {}),
      });
    });
    const convo = this.c.getOrCreateConvo(groupId);
    convo.type = 'group';
    convo.name ??= p.name ?? undefined;
    convo.approved = !g.invitePending;
    convo.active = true;
    this.c.touchConvo(convo);
    this.dirty();
    this.c.emit();
  }

  private newGroup(id: string): GroupState {
    return {
      id,
      keys: [],
      seenKeyHashes: [],
      rawInfo: [],
      rawMembers: [],
      members: [],
      invitePending: false,
      inviteResponseSent: false,
      kicked: false,
      destroyed: false,
      joinedAt: Date.now(),
      lastHashes: {},
      seen: [],
    };
  }

  all(): Array<GroupState> {
    return [...this.groups.values()];
  }

  /**
   * session-desktop handleGroupUpdate: the 03 groups of our UserGroups config (joined, accepted,
   * promoted or left on another device, or after signing in). Once the configs are synced, groups
   * that are no longer listed were left or deleted elsewhere and are removed here too.
   */
  applyUserGroups(entries: Array<GroupEntry>, synced: boolean) {
    const listed = new Set(entries.map(e => e.id));
    for (const e of entries) {
      let g = this.groups.get(e.id);
      const convo = this.c.getOrCreateConvo(e.id);
      convo.type = 'group';
      if (!g) {
        g = this.newGroup(e.id);
        g.joinedAt = e.joinedSeconds ? e.joinedSeconds * 1000 : Date.now();
        g.invitePending = e.invited;
        g.inviteResponseSent = !e.invited;
        g.kicked = e.removedStatus === 1;
        g.destroyed = e.removedStatus === 2;
        g.name = e.name || undefined;
        this.groups.set(e.id, g);
        convo.name = e.name || convo.name;
        convo.active = true;
        if (!this.c.messages.get(e.id)?.length) convo.lastActivity = g.joinedAt;
        if (!g.invitePending && !g.kicked && !g.destroyed) void this.pollGroup(e.id).catch(err => this.c.log('warn', `group poll: ${err.message}`));
      } else if (g.invitePending && !e.invited) {
        // accepted on another device
        g.invitePending = false;
        g.inviteResponseSent = true;
        void this.pollGroup(e.id).catch(err => this.c.log('warn', `group poll: ${err.message}`));
      }
      if (e.secretKey && !g.adminSeed) g.adminSeed = e.secretKey.slice(0, 32);
      if (e.authData && !g.authData && !g.adminSeed) g.authData = e.authData;
      if (e.removedStatus === 2) g.destroyed = true;
      else if (e.removedStatus === 1) g.kicked = true;
      convo.approved = !g.invitePending;
      convo.approvedMe = true;
      // the priority is the one field of a known 03 group that comes from UserGroups (session-desktop)
      convo.priority = Math.max(0, e.priority);
      this.c.touchConvo(convo);
    }
    if (synced) {
      for (const g of [...this.groups.values()]) {
        if (listed.has(g.id)) continue;
        this.groups.delete(g.id);
        this.c.deleteConversation(g.id);
      }
    }
    this.dirty();
  }

  async acceptInvite(groupId: string) {
    const g = this.groups.get(groupId);
    if (!g) return;
    g.invitePending = false;
    this.c.configGroups(cfg => userGroupsSet(cfg, { id: groupId, invitePending: false }));
    const convo = this.c.getOrCreateConvo(groupId);
    convo.approved = true;
    convo.active = true;
    convo.hidden = false;
    this.c.touchConvo(convo);
    this.dirty();
    this.c.emit();
    await this.pollGroup(groupId);
  }

  /** Delete a group invite: the group is forgotten without telling anyone (session-desktop, Android). */
  async declineInvite(groupId: string) {
    const g = this.groups.get(groupId);
    if (!g) return;
    const hash = g.inviteHash;
    this.groups.delete(groupId);
    this.c.configForgetGroup(groupId);
    this.c.deleteConversation(groupId);
    this.dirty();
    this.c.emit();
    if (hash) {
      await this.c.net
        .swarmBatch(this.c.sessionId, () => [deleteHashesRequest(this.c.id, [hash])])
        .catch(e => this.c.log('warn', `could not remove the group invite from the swarm: ${e.message}`));
    }
  }

  // -------------------------------------------------------------------- polling

  activeGroups(): Array<GroupState> {
    return [...this.groups.values()].filter(g => !g.invitePending && !g.kicked && !g.destroyed && (g.authData || g.adminSeed));
  }

  async pollAll() {
    await Promise.allSettled(this.activeGroups().map(g => this.pollGroup(g.id)));
  }

  async pollGroup(groupId: string) {
    if (this.polling.has(groupId)) return;
    this.polling.add(groupId);
    try {
      for (let i = 0; i < 5; i++) {
        const more = await this.pollGroupOnce(groupId);
        if (!more) break;
      }
    } finally {
      this.polling.delete(groupId);
    }
  }

  private async pollGroupOnce(groupId: string): Promise<boolean> {
    const g = this.groups.get(groupId);
    if (!g) return false;
    const sizes = maxSizeMap(GROUP_POLL_NAMESPACES);
    let results;
    let nodeEd = '';
    try {
      results = await this.groupBatch(g, (n: Snode) => {
        nodeEd = n.ed25519;
        const ts = this.c.net.now();
        return GROUP_POLL_NAMESPACES.map(ns => ({
          method: 'retrieve',
          params: {
            namespace: ns,
            last_hash: g.lastHashes[`${n.ed25519}:${ns}`] ?? '',
            max_size: sizes.get(ns),
            ...this.authParams(g, 'retrieve', ns, ts),
          },
        }));
      });
    } catch (e) {
      this.c.log('warn', `group poll failed: ${(e as Error).message}`);
      return false;
    }
    let more = false;
    const byNs = new Map<number, Array<RetrievedMessage>>();
    let unauthorized = 0;
    results.forEach((r, i) => {
      const ns = GROUP_POLL_NAMESPACES[i];
      if (r.code === 401 || r.code === 403) {
        if (ns !== GROUP_NS.RevokedRetrievable) unauthorized++;
        return;
      }
      if (r.code !== 200) return;
      const msgs = ((r.body.messages as Array<RetrievedMessage>) ?? []).filter(m => typeof m?.hash === 'string');
      if (r.body.more) more = true;
      if (msgs.length) g.lastHashes[`${nodeEd}:${ns}`] = msgs[msgs.length - 1].hash;
      byNs.set(ns, msgs);
    });
    // keys first, then configs, then messages (like libsession's meta merge)
    for (const m of byNs.get(GROUP_NS.Keys) ?? []) this.loadKeysMessage(g, m);
    const infoMsgs = byNs.get(GROUP_NS.Info) ?? [];
    const memMsgs = byNs.get(GROUP_NS.Members) ?? [];
    this.storeRaw(g.rawInfo, infoMsgs);
    this.storeRaw(g.rawMembers, memMsgs);
    this.reloadConfigs(g);
    for (const m of byNs.get(GROUP_NS.RevokedRetrievable) ?? []) this.handleRevoked(g, m);
    for (const m of byNs.get(GROUP_NS.Messages) ?? []) await this.handleGroupMessage(g, m);
    if (unauthorized >= 3 && !g.adminSeed) {
      // our subaccount was revoked: we were removed from the group
      this.markKicked(g);
    }
    if (!g.invitePending && !g.inviteResponseSent && !g.adminSeed && g.keys.length && !g.kicked) {
      g.inviteResponseSent = true;
      void this.sendInviteResponse(g).catch(e => {
        g.inviteResponseSent = false;
        this.c.log('warn', `invite response failed: ${e.message}`);
      });
    }
    this.dirty();
    this.c.emit();
    return more;
  }

  private storeRaw(list: Array<{ hash: string; data: string; exp: number }>, msgs: Array<RetrievedMessage>) {
    const now = Date.now();
    for (const m of msgs) {
      if (!list.some(x => x.hash === m.hash)) list.push({ hash: m.hash, data: m.data, exp: m.expiration ?? now + TTL.CONFIG });
    }
    const keep = list.filter(x => x.exp > now).slice(-12);
    list.splice(0, list.length, ...keep);
  }

  private loadKeysMessage(g: GroupState, m: RetrievedMessage) {
    if (g.seenKeyHashes.includes(m.hash)) return;
    try {
      const parsed = parseKeysMessage(
        fromBase64(m.data),
        groupPkFromId(g.id),
        m.timestamp ?? Date.now(),
        g.adminSeed ? { adminSeed: g.adminSeed } : { member: this.c.id }
      );
      if (parsed.keys.length) g.keys = mergeKeys(g.keys, parsed.keys);
      g.seenKeyHashes.push(m.hash);
      if (g.seenKeyHashes.length > 50) g.seenKeyHashes.splice(0, g.seenKeyHashes.length - 50);
    } catch (e) {
      this.c.log('warn', `invalid group keys message: ${(e as Error).message}`);
    }
  }

  private parseConfigs(g: GroupState, raw: Array<{ data: string }>, domain: 'groups::Info' | 'groups::Members'): ConfigMessage | null {
    const keys = keysNewestFirst(g.keys);
    if (!keys.length) return null;
    const parsed: Array<ConfigMessage> = [];
    for (const r of raw) {
      try {
        const plain = openGroupConfig(fromBase64(r.data), keys, domain);
        if (plain) parsed.push(parseConfigMessage(plain, groupPkFromId(g.id)));
      } catch {
        /* not decryptable / not signed by the group */
      }
    }
    return selectConfig(parsed);
  }

  private reloadConfigs(g: GroupState) {
    const info = this.parseConfigs(g, g.rawInfo, 'groups::Info');
    const mem = this.parseConfigs(g, g.rawMembers, 'groups::Members');
    if (info && (!g.infoCfg || toHex(info.serialized) !== toHex(g.infoCfg))) {
      const prev = g.infoCfg ? parseConfigMessage(g.infoCfg, null) : null;
      if (!prev || info.seqno >= prev.seqno) {
        g.infoCfg = info.serialized;
        this.applyInfo(g, readGroupInfo(info.data));
      }
    }
    if (mem && (!g.membersCfg || toHex(mem.serialized) !== toHex(g.membersCfg))) {
      const prev = g.membersCfg ? parseConfigMessage(g.membersCfg, null) : null;
      if (!prev || mem.seqno >= prev.seqno) {
        g.membersCfg = mem.serialized;
        g.members = readGroupMembers(mem.data);
        for (const m of g.members) {
          if (m.sessionId === this.c.sessionId) continue;
          const conv = this.c.convos.get(m.sessionId);
          if (!conv?.name && m.name) {
            const cc = this.c.getOrCreateConvo(m.sessionId);
            cc.name = m.name;
            if (m.avatarUrl && m.avatarKey && !cc.avatar) {
              cc.avatar = { url: m.avatarUrl, key: m.avatarKey, state: 'pending' };
              void this.c.downloadAvatar(m.sessionId);
            }
            this.c.touchConvo(cc);
          }
        }
        if (!g.adminSeed && g.members.length && !g.members.some(m => m.sessionId === this.c.sessionId)) {
          this.markKicked(g);
        }
      }
    }
  }

  private applyInfo(g: GroupState, info: GroupInfo) {
    g.info = info;
    g.name = info.name ?? g.name;
    const convo = this.c.getOrCreateConvo(g.id);
    convo.type = 'group';
    if (info.name) convo.name = info.name;
    convo.expirationMode = info.expirySeconds > 0 ? 'deleteAfterSend' : 'off';
    convo.expirationSeconds = info.expirySeconds;
    if (info.avatarUrl && info.avatarKey) {
      if (!convo.avatar || convo.avatar.url !== info.avatarUrl) {
        convo.avatar = { url: info.avatarUrl, key: info.avatarKey, state: 'pending' };
        void this.c.downloadAvatar(g.id);
      }
    } else if (convo.avatar) {
      convo.avatar = undefined;
    }
    if (info.deleteBeforeSeconds > 0) {
      const cutoff = info.deleteBeforeSeconds * 1000;
      const msgs = this.c.messages.get(g.id) ?? [];
      const keep = msgs.filter(m => m.sentAt > cutoff);
      if (keep.length !== msgs.length) {
        this.c.messages.set(g.id, keep);
        this.c.touchMessages(g.id);
      }
    }
    if (info.destroyed && !g.destroyed) {
      g.destroyed = true;
      this.c.configGroups(cfg => userGroupsMarkDestroyed(cfg, g.id));
      this.c.addSystemMessage(g.id, this.c.sessionId, this.c.net.now(), 'group-destroyed');
    }
    this.c.touchConvo(convo);
  }

  private markKicked(g: GroupState) {
    if (g.kicked) return;
    g.kicked = true;
    g.authData = undefined;
    this.c.configGroups(cfg => userGroupsMarkKicked(cfg, g.id));
    this.c.addSystemMessage(g.id, this.c.sessionId, this.c.net.now(), 'group-kicked');
    this.dirty();
  }

  private handleRevoked(g: GroupState, m: RetrievedMessage) {
    const dec = decryptForMultipleSimple(fromBase64(m.data), this.c.id, groupPkFromId(g.id), KICKED_DOMAIN);
    if (!dec || dec.length < 33) return;
    if (toHex(dec.subarray(0, 32)) !== toHex(this.c.id.xPk)) return;
    const gen = Number(new TextDecoder().decode(dec.subarray(32)));
    const currentGen = g.keys.length ? g.keys[g.keys.length - 1].generation : -1;
    if (Number.isFinite(gen) && gen >= currentGen) this.markKicked(g);
  }

  private seenHas(g: GroupState, hash: string) {
    return g.seen.some(([h]) => h === hash);
  }

  private async handleGroupMessage(g: GroupState, m: RetrievedMessage) {
    if (this.seenHas(g, m.hash)) return;
    g.seen.push([m.hash, m.expiration ?? Date.now() + TTL.CONTENT]);
    if (g.seen.length > 2000) g.seen.splice(0, g.seen.length - 2000);
    let d;
    try {
      d = decodeGroupEnvelope(fromBase64(m.data), keysNewestFirst(g.keys), g.id);
    } catch (e) {
      this.c.log('debug', `undecryptable group message: ${(e as Error).message}`);
      // retry later when more keys might be known
      g.seen = g.seen.filter(([h]) => h !== m.hash);
      return;
    }
    const sig = num(d.content.sigTimestamp);
    if (sig && sig !== d.envelopeTimestamp) return;
    const sender = d.sender;
    const sentAt = d.envelopeTimestamp;
    // deleted chats stay deleted (duress "delete chats")
    if (sentAt < this.c.ignoreBefore) return;
    const dm = d.content.dataMessage as SessionProtos.DataMessage | undefined;
    if (dm?.groupUpdateMessage) {
      this.c.applyIncomingProfile(sender, dm.profile, dm.profileKey);
      await this.handleInGroupUpdate(g, sender, sentAt, dm.groupUpdateMessage, m.hash);
      return;
    }
    if (dm) {
      await this.c.ingestDataMessage({ convoId: g.id, sender, sentAt, hash: m.hash, content: d.content, dm, isGroup: true, retrieveExpiration: m.expiration });
      return;
    }
    if (d.content.unsendRequest) this.c.handleUnsendIn(g.id, sender, d.content.unsendRequest);
  }

  private verifyAdminSig(g: GroupState, sig: Uint8Array | null | undefined, data: string) {
    return !!sig && sig.length === 64 && sodium().crypto_sign_verify_detached(sig, utf8(data), groupPkFromId(g.id));
  }

  private async handleInGroupUpdate(g: GroupState, sender: string, sentAt: number, u: SessionProtos.IGroupUpdateMessage, hash: string) {
    if (u.infoChangeMessage) {
      const ic = u.infoChangeMessage;
      if (!this.verifyAdminSig(g, ic.adminSignature, `INFO_CHANGE${ic.type}${sentAt}`)) return;
      const T = SessionProtos.GroupUpdateInfoChangeMessage.Type;
      if (ic.type === T.NAME) {
        const name = ic.updatedName ?? '';
        this.c.addSystemMessage(g.id, sender, sentAt, 'group-update', hash, name, undefined, undefined, { type: 'name', name });
      } else if (ic.type === T.AVATAR) this.c.addSystemMessage(g.id, sender, sentAt, 'group-update', hash, undefined, undefined, undefined, { type: 'avatar' });
      else if (ic.type === T.DISAPPEARING_MESSAGES) {
        const secs = ic.updatedExpiration ?? 0;
        this.c.addSystemMessage(g.id, sender, sentAt, 'expiration-update', hash, undefined, undefined, { mode: secs ? 'deleteAfterSend' : 'off', seconds: secs });
      }
      return;
    }
    if (u.memberChangeMessage) {
      const mc = u.memberChangeMessage;
      if (!this.verifyAdminSig(g, mc.adminSignature, `MEMBER_CHANGE${mc.type}${sentAt}`)) return;
      const T = SessionProtos.GroupUpdateMemberChangeMessage.Type;
      const type = mc.type === T.ADDED ? 'added' : mc.type === T.REMOVED ? 'removed' : 'promoted';
      this.c.addSystemMessage(g.id, sender, sentAt, 'group-update', hash, undefined, undefined, undefined, { type, ids: mc.memberSessionIds ?? [] });
      if (mc.type === T.REMOVED && (mc.memberSessionIds ?? []).includes(this.c.sessionId)) this.markKicked(g);
      return;
    }
    if (u.memberLeftMessage || u.memberLeftNotificationMessage) {
      if (sender === this.c.sessionId) return;
      if (!this.c.getMessages(g.id).some(x => x.author === sender && x.update?.type === 'left' && Math.abs(x.sentAt - sentAt) < 5000)) {
        this.c.addSystemMessage(g.id, sender, sentAt, 'group-update', hash, undefined, undefined, undefined, { type: 'left', ids: [sender] });
      }
      if (u.memberLeftMessage && g.adminSeed) void this.removeMembers(g.id, [sender], { silent: true }).catch(() => undefined);
      return;
    }
    if (u.inviteResponse) {
      if (g.adminSeed && u.inviteResponse.isApproved) await this.markInviteAccepted(g, sender);
      return;
    }
    if (u.deleteMemberContent) {
      const dc = u.deleteMemberContent;
      const sids = dc.memberSessionIds ?? [];
      const hashes = dc.messageHashes ?? [];
      const adminOk = this.verifyAdminSig(g, dc.adminSignature, `DELETE_CONTENT${sentAt}${sids.join('')}${hashes.join('')}`);
      const msgs = this.c.messages.get(g.id) ?? [];
      for (const msg of msgs) {
        const byHash = msg.hash && hashes.includes(msg.hash) && (adminOk || msg.author === sender);
        const byMember = adminOk && sids.includes(msg.author);
        if (byHash || byMember) this.c.markDeleted(msg);
      }
      this.c.touchMessages(g.id);
    }
  }

  // -------------------------------------------------------------------- sending

  encKey(g: GroupState): Uint8Array {
    if (!g.keys.length) throw new Error('group keys are not known yet');
    return g.keys[g.keys.length - 1].key;
  }

  async sendContent(groupId: string, content: Uint8Array, sentAt: number, ttl: number): Promise<string | undefined> {
    const g = this.groups.get(groupId);
    if (!g) throw new Error('unknown group');
    if (g.kicked || g.destroyed) throw new Error('you are no longer a member of this group');
    if (!g.keys.length) await this.pollGroup(groupId);
    const data = encodeForGroup(content, this.c.id, sentAt, groupId, this.encKey(g));
    const results = await this.groupBatch(g, () => [this.storeReq(g, GROUP_NS.Messages, data, ttl)]);
    if (results[0].code !== 200) throw new Error(`group store failed (${results[0].code})`);
    const hash = results[0].body.hash as string | undefined;
    if (hash) g.seen.push([hash, Date.now() + ttl]);
    return hash;
  }

  private groupUpdateContent(sentAt: number, update: SessionProtos.IGroupUpdateMessage, withProfile = true): Uint8Array {
    const profile = withProfile ? this.c.outgoingProfileProto() : {};
    return SessionProtos.Content.encode({
      sigTimestamp: sentAt,
      dataMessage: { groupUpdateMessage: update, ...profile },
    }).finish();
  }

  private async sendInviteResponse(g: GroupState) {
    const sentAt = await this.c.networkNow();
    await this.sendContent(g.id, this.groupUpdateContent(sentAt, { inviteResponse: { isApproved: true } }), sentAt, TTL.CONTENT);
  }

  async leaveGroup(groupId: string) {
    const g = this.groups.get(groupId);
    if (!g) return;
    if (!g.kicked && !g.destroyed && g.keys.length) {
      const sentAt = await this.c.networkNow();
      await this.sendContent(groupId, this.groupUpdateContent(sentAt, { memberLeftMessage: {} }, false), sentAt, TTL.CONTENT).catch(() => undefined);
      await this.sendContent(groupId, this.groupUpdateContent(sentAt + 1, { memberLeftNotificationMessage: {} }, false), sentAt + 1, TTL.CONTENT).catch(() => undefined);
    }
    this.groups.delete(groupId);
    this.c.configForgetGroup(groupId);
    this.c.deleteConversation(groupId);
    this.dirty();
  }

  // -------------------------------------------------------------------- admin

  private currentConfig(cfg: Uint8Array | undefined): ConfigMessage | null {
    return cfg ? parseConfigMessage(cfg, null) : null;
  }

  private async pushConfigs(g: GroupState, opts: { keysMsg?: Uint8Array; infoData?: BtDict; membersData?: BtDict; extra?: Array<Req> }) {
    const sk = this.groupSk(g);
    if (!sk) throw new Error('only admins can change the group');
    const key = this.encKey(g);
    const reqs: Array<Req> = [];
    if (opts.keysMsg) reqs.push(this.storeReq(g, GROUP_NS.Keys, opts.keysMsg, TTL.CONFIG));
    if (opts.infoData) {
      const next = incrementConfig(this.currentConfig(g.infoCfg), opts.infoData, sk);
      reqs.push(this.storeReq(g, GROUP_NS.Info, sealGroupConfig(next.serialized, key, 'groups::Info'), TTL.CONFIG));
      g.infoCfg = next.serialized;
      this.applyInfo(g, readGroupInfo(next.data));
    }
    if (opts.membersData) {
      const next = incrementConfig(this.currentConfig(g.membersCfg), opts.membersData, sk);
      reqs.push(this.storeReq(g, GROUP_NS.Members, sealGroupConfig(next.serialized, key, 'groups::Members'), TTL.CONFIG));
      g.membersCfg = next.serialized;
      g.members = readGroupMembers(next.data);
    }
    reqs.push(...(opts.extra ?? []));
    const results = await this.groupBatch(g, () => reqs);
    const bad = results.find(r => r.code !== 200);
    if (bad) throw new Error(`group update rejected (${bad.code})`);
    this.dirty();
    this.c.emit();
  }

  private memberRecord(sessionId: string, admin: boolean): GroupMember {
    const isMe = sessionId === this.c.sessionId;
    const conv = this.c.convos.get(sessionId);
    const avatar = isMe ? this.c.account.avatar : conv?.avatar;
    return {
      sessionId,
      name: isMe ? this.c.account.displayName : conv?.name,
      avatarUrl: avatar?.url,
      avatarKey: avatar?.key,
      profileUpdatedSeconds: isMe ? this.c.account.profileUpdatedAt : conv?.profileUpdatedAt ?? 0,
      admin,
      inviteStatus: admin ? 0 : 1,
      promotionStatus: 0,
      removedStatus: 0,
      supplement: false,
    };
  }

  /** Creates a new group with us as the admin and invites `memberIds`. */
  async createGroup(name: string, memberIds: Array<string>): Promise<string> {
    const s = sodium();
    const trimmed = name.trim().slice(0, 100);
    if (!trimmed) throw new Error('A group name is required');
    const members = [...new Set(memberIds.map(m => m.trim().toLowerCase()))].filter(m => m !== this.c.sessionId);
    if (members.some(m => !/^05[0-9a-f]{64}$/.test(m))) throw new Error('Invalid Account ID in member list');
    if (members.length + 1 > 100) throw new Error('Groups are limited to 100 members');
    const seed = randomBytes(32);
    const kp = s.crypto_sign_seed_keypair(seed);
    const groupId = `03${toHex(kp.publicKey)}`;
    const g = this.newGroup(groupId);
    g.adminSeed = seed;
    g.inviteResponseSent = true;
    g.name = trimmed;
    this.groups.set(groupId, g);
    this.c.configGroups(cfg =>
      userGroupsSet(cfg, { id: groupId, secretKey: kp.privateKey, name: trimmed, joinedSeconds: Math.floor(this.c.net.now() / 1000), invitePending: false, priority: 0 })
    );
    const all = [this.c.sessionId, ...members];
    const { message: keysMsg, key } = buildRekey(kp.privateKey, all, 0);
    g.keys = mergeKeys([], [{ key, generation: 0, timestamp: this.c.net.now() }]);
    const infoData: BtDict = new Map();
    setInfoField(infoData, 'n', trimmed);
    setInfoField(infoData, 'c', Math.floor(this.c.net.now() / 1000));
    const membersData: BtDict = new Map();
    writeGroupMember(membersData, this.memberRecord(this.c.sessionId, true));
    for (const m of members) writeGroupMember(membersData, this.memberRecord(m, false));
    const convo = this.c.getOrCreateConvo(groupId);
    convo.type = 'group';
    convo.name = trimmed;
    convo.approved = true;
    convo.approvedMe = true;
    convo.active = true;
    convo.lastActivity = Date.now();
    this.c.touchConvo(convo);
    const sentAt = await this.c.networkNow();
    const change = this.memberChangeContent(g, kp.privateKey, SessionProtos.GroupUpdateMemberChangeMessage.Type.ADDED, members, sentAt);
    await this.pushConfigs(g, {
      keysMsg,
      infoData,
      membersData,
      extra: members.length ? [this.storeReq(g, GROUP_NS.Messages, encodeForGroup(change, this.c.id, sentAt, groupId, key), TTL.CONTENT)] : [],
    });
    if (members.length) this.c.addSystemMessage(groupId, this.c.sessionId, sentAt, 'group-update', undefined, undefined, undefined, undefined, { type: 'added', ids: members });
    await Promise.allSettled(members.map(m => this.sendInvite(g, kp.privateKey, m)));
    this.dirty();
    this.c.emit();
    return groupId;
  }

  private memberChangeContent(g: GroupState, sk: Uint8Array, type: number, ids: Array<string>, sentAt: number) {
    const adminSignature = sodium().crypto_sign_detached(utf8(`MEMBER_CHANGE${type}${sentAt}`), sk);
    return this.groupUpdateContent(sentAt, { memberChangeMessage: { type, memberSessionIds: ids, historyShared: false, adminSignature } });
  }

  private async sendInvite(g: GroupState, sk: Uint8Array, member: string) {
    const sentAt = await this.c.networkNow();
    const adminSignature = sodium().crypto_sign_detached(utf8(`INVITE${member}${sentAt}`), sk);
    const content = SessionProtos.Content.encode({
      sigTimestamp: sentAt,
      dataMessage: {
        ...this.c.outgoingProfileProto(),
        groupUpdateMessage: {
          inviteMessage: { groupSessionId: g.id, name: g.info?.name ?? g.name ?? '', memberAuthData: makeSubaccount(sk, member), adminSignature },
        },
      },
    }).finish();
    await this.c.storeTo(member, encodeFor1o1(content, this.c.id, sentAt, member), TTL.CONTENT);
  }

  private membersDataCopy(g: GroupState): BtDict {
    const cfg = this.currentConfig(g.membersCfg);
    return cfg ? (structuredClone(cfg.data) as BtDict) : new Map();
  }

  private infoDataCopy(g: GroupState): BtDict {
    const cfg = this.currentConfig(g.infoCfg);
    return cfg ? (structuredClone(cfg.data) as BtDict) : new Map();
  }

  private async markInviteAccepted(g: GroupState, member: string) {
    const m = g.members.find(x => x.sessionId === member);
    if (!m || m.inviteStatus === 0) return;
    const data = this.membersDataCopy(g);
    writeGroupMember(data, { ...m, inviteStatus: 0 });
    await this.pushConfigs(g, { membersData: data }).catch(e => this.c.log('warn', `members push failed: ${e.message}`));
  }

  async addMembers(groupId: string, ids: Array<string>) {
    const g = this.groups.get(groupId);
    const sk = g && this.groupSk(g);
    if (!g || !sk) throw new Error('only admins can add members');
    const fresh = [...new Set(ids.map(x => x.trim().toLowerCase()))].filter(x => /^05[0-9a-f]{64}$/.test(x) && !g.members.some(m => m.sessionId === x));
    if (!fresh.length) return;
    const membersData = this.membersDataCopy(g);
    for (const m of fresh) writeGroupMember(membersData, this.memberRecord(m, false));
    const all = [...g.members.map(m => m.sessionId), ...fresh];
    const gen = (g.keys.length ? g.keys[g.keys.length - 1].generation : -1) + 1;
    const { message: keysMsg, key } = buildRekey(sk, all, gen);
    g.keys = mergeKeys(g.keys, [{ key, generation: gen, timestamp: this.c.net.now() }]);
    const sentAt = await this.c.networkNow();
    const change = this.memberChangeContent(g, sk, SessionProtos.GroupUpdateMemberChangeMessage.Type.ADDED, fresh, sentAt);
    await this.pushConfigs(g, {
      keysMsg,
      infoData: this.infoDataCopy(g),
      membersData,
      extra: [this.storeReq(g, GROUP_NS.Messages, encodeForGroup(change, this.c.id, sentAt, groupId, key), TTL.CONTENT)],
    });
    this.c.addSystemMessage(groupId, this.c.sessionId, sentAt, 'group-update', undefined, undefined, undefined, undefined, { type: 'added', ids: fresh });
    await Promise.allSettled(fresh.map(m => this.sendInvite(g, sk, m)));
  }

  async removeMembers(groupId: string, ids: Array<string>, opts: { silent?: boolean } = {}) {
    const g = this.groups.get(groupId);
    const sk = g && this.groupSk(g);
    if (!g || !sk) throw new Error('only admins can remove members');
    const gone = ids.filter(x => x !== this.c.sessionId && g.members.some(m => m.sessionId === x));
    if (!gone.length) return;
    const membersData = this.membersDataCopy(g);
    for (const x of gone) removeGroupMember(membersData, x);
    const remaining = g.members.map(m => m.sessionId).filter(x => !gone.includes(x));
    const gen = (g.keys.length ? g.keys[g.keys.length - 1].generation : -1) + 1;
    const { message: keysMsg, key } = buildRekey(sk, remaining, gen);
    g.keys = mergeKeys(g.keys, [{ key, generation: gen, timestamp: this.c.net.now() }]);
    const ts = this.c.net.now();
    const tokens = gone.map(x => toHex(subaccountToken(sk, x)));
    const revokeSig = sodium().crypto_sign_detached(concat(utf8(`revoke_subaccount${ts}`), fromHex(tokens.join(''))), sk);
    const kicked = encryptForMultipleSimple(
      gone.map(x => concat(fromHex(x.slice(2)), utf8(String(gen)))),
      gone.map(x => fromHex(x.slice(2))),
      sk,
      KICKED_DOMAIN
    );
    const sentAt = await this.c.networkNow();
    const extra: Array<Req> = [
      { method: 'revoke_subaccount', params: { pubkey: g.id, signature: toBase64(revokeSig), revoke: tokens, timestamp: ts } },
      this.storeReq(g, GROUP_NS.RevokedRetrievable, kicked, TTL.CONFIG),
    ];
    if (!opts.silent) {
      const change = this.memberChangeContent(g, sk, SessionProtos.GroupUpdateMemberChangeMessage.Type.REMOVED, gone, sentAt);
      extra.push(this.storeReq(g, GROUP_NS.Messages, encodeForGroup(change, this.c.id, sentAt, groupId, key), TTL.CONTENT));
    }
    await this.pushConfigs(g, { keysMsg, infoData: this.infoDataCopy(g), membersData, extra });
    if (!opts.silent) this.c.addSystemMessage(groupId, this.c.sessionId, sentAt, 'group-update', undefined, undefined, undefined, undefined, { type: 'removed', ids: gone });
  }

  async renameGroup(groupId: string, name: string, description?: string) {
    const g = this.groups.get(groupId);
    const sk = g && this.groupSk(g);
    if (!g || !sk) throw new Error('only admins can rename the group');
    const trimmed = name.trim().slice(0, 100);
    if (!trimmed) throw new Error('A group name is required');
    const infoData = this.infoDataCopy(g);
    setInfoField(infoData, 'n', trimmed);
    if (description !== undefined) setInfoField(infoData, 'o', description.trim().slice(0, 600));
    const sentAt = await this.c.networkNow();
    const T = SessionProtos.GroupUpdateInfoChangeMessage.Type;
    const adminSignature = sodium().crypto_sign_detached(utf8(`INFO_CHANGE${T.NAME}${sentAt}`), sk);
    const change = this.groupUpdateContent(sentAt, { infoChangeMessage: { type: T.NAME, updatedName: trimmed, adminSignature } });
    await this.pushConfigs(g, {
      infoData,
      extra: [this.storeReq(g, GROUP_NS.Messages, encodeForGroup(change, this.c.id, sentAt, groupId, this.encKey(g)), TTL.CONTENT)],
    });
    this.c.addSystemMessage(groupId, this.c.sessionId, sentAt, 'group-update', undefined, trimmed, undefined, undefined, { type: 'name', name: trimmed });
  }

  async setGroupAvatar(groupId: string, data: Uint8Array) {
    const g = this.groups.get(groupId);
    const sk = g && this.groupSk(g);
    if (!g || !sk) throw new Error('only admins can change the group picture');
    const { encrypted, key } = attachmentEncrypt(this.c.id.seed, data, AttachmentDomain.PROFILE_PIC);
    const up = await uploadToFileServer(this.c.net, encrypted);
    const infoData = this.infoDataCopy(g);
    setInfoField(infoData, 'p', up.url);
    setInfoField(infoData, 'q', key);
    const sentAt = await this.c.networkNow();
    const T = SessionProtos.GroupUpdateInfoChangeMessage.Type;
    const adminSignature = sodium().crypto_sign_detached(utf8(`INFO_CHANGE${T.AVATAR}${sentAt}`), sk);
    const change = this.groupUpdateContent(sentAt, { infoChangeMessage: { type: T.AVATAR, adminSignature } });
    await this.c.storeAvatarBytes(groupId, data);
    await this.pushConfigs(g, {
      infoData,
      extra: [this.storeReq(g, GROUP_NS.Messages, encodeForGroup(change, this.c.id, sentAt, groupId, this.encKey(g)), TTL.CONTENT)],
    });
  }

  async setGroupExpiration(groupId: string, seconds: number) {
    const g = this.groups.get(groupId);
    const sk = g && this.groupSk(g);
    if (!g || !sk) throw new Error('only admins can change disappearing messages in groups');
    const infoData = this.infoDataCopy(g);
    setInfoField(infoData, 'E', seconds > 0 ? seconds : null);
    const sentAt = await this.c.networkNow();
    const T = SessionProtos.GroupUpdateInfoChangeMessage.Type;
    const adminSignature = sodium().crypto_sign_detached(utf8(`INFO_CHANGE${T.DISAPPEARING_MESSAGES}${sentAt}`), sk);
    const change = this.groupUpdateContent(sentAt, { infoChangeMessage: { type: T.DISAPPEARING_MESSAGES, updatedExpiration: seconds, adminSignature } });
    await this.pushConfigs(g, {
      infoData,
      extra: [this.storeReq(g, GROUP_NS.Messages, encodeForGroup(change, this.c.id, sentAt, groupId, this.encKey(g)), TTL.CONTENT)],
    });
    this.c.addSystemMessage(groupId, this.c.sessionId, sentAt, 'expiration-update', undefined, undefined, undefined, { mode: seconds ? 'deleteAfterSend' : 'off', seconds });
  }

  /** Admin: delete the group for everyone. */
  async destroyGroup(groupId: string) {
    const g = this.groups.get(groupId);
    const sk = g && this.groupSk(g);
    if (!g || !sk) throw new Error('only admins can delete the group for everyone');
    const infoData = this.infoDataCopy(g);
    setInfoField(infoData, '!', 1);
    await this.pushConfigs(g, { infoData });
    this.groups.delete(groupId);
    this.c.configForgetGroup(groupId);
    this.c.deleteConversation(groupId);
    this.dirty();
  }

  async promote(groupId: string, member: string) {
    const g = this.groups.get(groupId);
    const sk = g && this.groupSk(g);
    if (!g || !sk || !g.adminSeed) throw new Error('only admins can promote members');
    const m = g.members.find(x => x.sessionId === member);
    if (!m) return;
    const sentAt = await this.c.networkNow();
    const content = SessionProtos.Content.encode({
      sigTimestamp: sentAt,
      dataMessage: { ...this.c.outgoingProfileProto(), groupUpdateMessage: { promoteMessage: { groupIdentitySeed: g.adminSeed, name: g.info?.name ?? g.name ?? '' } } },
    }).finish();
    await this.c.storeTo(member, encodeFor1o1(content, this.c.id, sentAt, member), TTL.CONTENT);
    const data = this.membersDataCopy(g);
    writeGroupMember(data, { ...m, admin: true, promotionStatus: 0, inviteStatus: 0 });
    const change = this.memberChangeContent(g, sk, SessionProtos.GroupUpdateMemberChangeMessage.Type.PROMOTED, [member], sentAt + 1);
    await this.pushConfigs(g, {
      membersData: data,
      extra: [this.storeReq(g, GROUP_NS.Messages, encodeForGroup(change, this.c.id, sentAt + 1, groupId, this.encKey(g)), TTL.CONTENT)],
    });
  }

  membersOf(groupId: string): Array<GroupMember> {
    return this.groups.get(groupId)?.members ?? [];
  }

  describe(groupId: string): { admin: boolean; members: number; pending: boolean; kicked: boolean; destroyed: boolean; description?: string } | null {
    const g = this.groups.get(groupId);
    if (!g) return null;
    return { admin: !!g.adminSeed, members: g.members.length, pending: g.invitePending, kicked: g.kicked, destroyed: g.destroyed, description: g.info?.description };
  }

  /** Whether `msg` in a group may be deleted for everyone by us (own message, or we are admin). */
  canDeleteForEveryone(msg: Message): boolean {
    const g = this.groups.get(msg.convoId);
    if (!g || !msg.hash) return false;
    return msg.outgoing || !!g.adminSeed;
  }

  async deleteForEveryone(msg: Message) {
    const g = this.groups.get(msg.convoId);
    if (!g || !msg.hash) throw new Error('cannot delete this message');
    const sentAt = await this.c.networkNow();
    const sk = this.groupSk(g);
    const dc: SessionProtos.IGroupUpdateDeleteMemberContentMessage = { memberSessionIds: [], messageHashes: [msg.hash] };
    if (sk) dc.adminSignature = sodium().crypto_sign_detached(utf8(`DELETE_CONTENT${sentAt}${''}${msg.hash}`), sk);
    await this.sendContent(g.id, this.groupUpdateContent(sentAt, { deleteMemberContent: dc }, false), sentAt, TTL.CONTENT);
    // also remove the message from the swarm when we can (admins, or our own messages via subaccount delete is not allowed)
    if (sk) {
      const ts = this.c.net.now();
      const sig = sodium().crypto_sign_detached(utf8(`delete${msg.hash}`), sk);
      await this.groupBatch(g, () => [{ method: 'delete', params: { pubkey: g.id, signature: toBase64(sig), messages: [msg.hash!], timestamp: ts } }]).catch(() => undefined);
    }
    this.c.markDeleted(msg);
    this.c.touchMessages(msg.convoId);
    this.c.emit();
  }

  xPk() {
    return edToX(this.c.id.edPk);
  }
}
