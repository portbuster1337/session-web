// Builders for outgoing `Content` protobufs, mirroring session-desktop
// ts/session/messages/outgoing/* (VisibleMessage, ReadReceiptMessage, TypingMessage,
// MessageRequestResponse, UnsendMessage, ExpirationTimerUpdateMessage, DataExtractionNotification).
import { SessionProtos } from '../core/proto';
import type { ExpirationMode } from './types';

export type OutgoingProfile = {
  displayName: string;
  /** file server url including fragment (e.g. #d) */
  avatarUrl?: string | null;
  avatarKey?: Uint8Array | null;
  updatedAtSeconds: number;
};

export type OutgoingPointer = {
  deprecatedId: number;
  contentType: string;
  key: Uint8Array;
  size: number;
  digest?: Uint8Array | null;
  fileName?: string;
  flags?: number;
  width?: number;
  height?: number;
  caption?: string;
  url: string;
};

function expirationFields(mode: ExpirationMode, seconds: number) {
  if (mode === 'off' || !seconds) return { expirationType: SessionProtos.Content.ExpirationType.UNKNOWN, expirationTimer: 0 };
  return {
    expirationType:
      mode === 'deleteAfterSend'
        ? SessionProtos.Content.ExpirationType.DELETE_AFTER_SEND
        : SessionProtos.Content.ExpirationType.DELETE_AFTER_READ,
    expirationTimer: seconds,
  };
}

function profileFields(p: OutgoingProfile | null) {
  if (!p || (!p.displayName && !p.avatarUrl)) return {};
  const profile: SessionProtos.ILokiProfile = { lastUpdateSeconds: p.updatedAtSeconds };
  if (p.displayName) profile.displayName = p.displayName;
  if (p.avatarUrl && p.avatarKey?.length === 32) {
    profile.profilePicture = p.avatarUrl;
    return { profile, profileKey: p.avatarKey };
  }
  return { profile };
}

export function visibleMessage(opts: {
  sentAt: number;
  body?: string;
  attachments?: Array<OutgoingPointer>;
  quote?: { id: number; author: string } | null;
  reaction?: { id: number; author: string; emoji: string; remove: boolean } | null;
  profile: OutgoingProfile | null;
  syncTarget?: string;
  expiration: { mode: ExpirationMode; seconds: number };
  /** communities: we take no message requests from their members (session-desktop OpenGroupVisibleMessage) */
  blocksCommunityMessageRequests?: boolean;
  /** an invitation to a community (session-desktop submitForOpenGroup: its full URL, and its name) */
  communityInvite?: { url: string; name: string } | null;
}): Uint8Array {
  const data: SessionProtos.IDataMessage = {
    ...profileFields(opts.profile),
  };
  if (opts.blocksCommunityMessageRequests !== undefined) data.blocksCommunityMessageRequests = opts.blocksCommunityMessageRequests;
  if (opts.body) data.body = opts.body;
  data.attachments = (opts.attachments ?? []).map(a => {
    const p: SessionProtos.IAttachmentPointer = {
      id: a.deprecatedId,
      contentType: a.contentType,
      size: a.size,
      url: a.url,
    };
    // (files in communities are not encrypted: no key)
    if (a.key.length) p.key = a.key;
    if (a.digest?.length) p.digest = a.digest;
    if (a.fileName) p.fileName = a.fileName;
    if (a.flags) p.flags = a.flags;
    if (a.width) p.width = Math.round(a.width);
    if (a.height) p.height = Math.round(a.height);
    if (a.caption) p.caption = a.caption;
    return p;
  });
  if (opts.quote) data.quote = { id: opts.quote.id, author: opts.quote.author };
  if (opts.communityInvite) data.openGroupInvitation = { url: opts.communityInvite.url, name: opts.communityInvite.name };
  if (opts.reaction) {
    data.reaction = {
      id: opts.reaction.id,
      author: opts.reaction.author,
      emoji: opts.reaction.emoji,
      action: opts.reaction.remove
        ? SessionProtos.DataMessage.Reaction.Action.REMOVE
        : SessionProtos.DataMessage.Reaction.Action.REACT,
    };
  }
  if (opts.syncTarget) data.syncTarget = opts.syncTarget;
  return SessionProtos.Content.encode({
    sigTimestamp: opts.sentAt,
    dataMessage: data,
    ...expirationFields(opts.expiration.mode, opts.expiration.seconds),
  }).finish();
}

export function expirationTimerUpdate(opts: {
  sentAt: number;
  mode: ExpirationMode;
  seconds: number;
  syncTarget?: string;
}): Uint8Array {
  const data: SessionProtos.IDataMessage = { flags: SessionProtos.DataMessage.Flags.EXPIRATION_TIMER_UPDATE };
  if (opts.syncTarget) data.syncTarget = opts.syncTarget;
  return SessionProtos.Content.encode({
    sigTimestamp: opts.sentAt,
    dataMessage: data,
    ...expirationFields(opts.mode, opts.seconds),
  }).finish();
}

export function readReceipt(sentAt: number, timestamps: Array<number>): Uint8Array {
  return SessionProtos.Content.encode({
    sigTimestamp: sentAt,
    receiptMessage: { type: SessionProtos.ReceiptMessage.Type.READ, timestamp: timestamps },
  }).finish();
}

export function typingMessage(sentAt: number, started: boolean): Uint8Array {
  return SessionProtos.Content.encode({
    sigTimestamp: sentAt,
    typingMessage: {
      timestamp: sentAt,
      action: started ? SessionProtos.TypingMessage.Action.STARTED : SessionProtos.TypingMessage.Action.STOPPED,
    },
  }).finish();
}

export function messageRequestResponse(sentAt: number, profile: OutgoingProfile | null): Uint8Array {
  return SessionProtos.Content.encode({
    sigTimestamp: sentAt,
    messageRequestResponse: { isApproved: true, ...profileFields(profile) },
  }).finish();
}

export function unsendRequest(sentAt: number, target: { timestamp: number; author: string }): Uint8Array {
  return SessionProtos.Content.encode({
    sigTimestamp: sentAt,
    unsendRequest: { timestamp: target.timestamp, author: target.author },
  }).finish();
}

export function dataExtractionNotification(sentAt: number, mediaSavedTimestamp: number): Uint8Array {
  return SessionProtos.Content.encode({
    sigTimestamp: sentAt,
    dataExtractionNotification: {
      type: SessionProtos.DataExtractionNotification.Type.MEDIA_SAVED,
      timestamp: mediaSavedTimestamp,
    },
  }).finish();
}
