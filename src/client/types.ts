export type ExpirationMode = 'off' | 'deleteAfterSend' | 'deleteAfterRead';

export type Avatar = {
  url: string;
  key: Uint8Array;
  /** vault record holding the decrypted image */
  localId?: string;
  contentType?: string;
  state?: 'pending' | 'ready' | 'failed';
};

export type Conversation = {
  id: string;
  name?: string;
  nickname?: string;
  avatar?: Avatar;
  /** seconds; newest profile info wins (LokiProfile.lastProfileUpdateSeconds) */
  profileUpdatedAt: number;
  /** we accepted them (or we started the conversation) */
  approved: boolean;
  /** they accepted us (they replied / sent a MessageRequestResponse) */
  approvedMe: boolean;
  blocked: boolean;
  /** hidden from the list (deleted conversation) until new activity */
  hidden: boolean;
  /** >0 pinned */
  priority: number;
  expirationMode: ExpirationMode;
  expirationSeconds: number;
  lastActivity: number;
  lastReadTs: number;
  unread: number;
  createdAt: number;
  draft?: string;
};

export type AttachmentState = 'pending' | 'uploading' | 'downloading' | 'ready' | 'failed' | 'expired';

export type Attachment = {
  id: string;
  contentType: string;
  fileName?: string;
  size: number;
  width?: number;
  height?: number;
  durationMs?: number;
  /** 1 = voice message */
  flags?: number;
  caption?: string;
  url?: string;
  key?: Uint8Array;
  digest?: Uint8Array;
  state: AttachmentState;
  error?: string;
  /** decrypted bytes are cached in the vault */
  local?: boolean;
};

export type MessageKind =
  | 'visible'
  | 'expiration-update'
  | 'unsupported'
  | 'call'
  | 'media-saved'
  | 'screenshot'
  | 'request-accepted'
  | 'group-invite'
  | 'community-invite';

export type Message = {
  id: string;
  convoId: string;
  author: string;
  outgoing: boolean;
  /** network timestamp of the message (envelope / sigTimestamp); (author, sentAt) identifies it */
  sentAt: number;
  receivedAt: number;
  kind: MessageKind;
  body?: string;
  attachments: Array<Attachment>;
  quote?: { id: number; author: string };
  /** emoji -> session ids that reacted */
  reactions?: Record<string, Array<string>>;
  status?: 'sending' | 'sent' | 'failed' | 'read';
  error?: string;
  hash?: string;
  expirationMode?: ExpirationMode;
  expirationSeconds?: number;
  expiresAt?: number;
  deleted?: boolean;
  invite?: { name: string; url?: string };
};

export type Settings = {
  readReceipts: boolean;
  typingIndicators: boolean;
  autoDownloadFromContacts: boolean;
  stripMetadata: boolean;
  notifications: boolean;
  notificationContent: 'none' | 'name' | 'message';
  autoLockMinutes: number;
};

export const DEFAULT_SETTINGS: Settings = {
  readReceipts: false,
  typingIndicators: false,
  autoDownloadFromContacts: true,
  stripMetadata: true,
  notifications: false,
  notificationContent: 'none',
  autoLockMinutes: 30,
};

export type AccountRecord = {
  seed: Uint8Array;
  createdAt: number;
  displayName: string;
  /** seconds */
  profileUpdatedAt: number;
  avatar?: Avatar & { uploadedAt?: number };
  /** true until the first poll has finished (to restore profile/contacts on sign in) */
  restoring?: boolean;
};

export type OutgoingFile = {
  data: Uint8Array;
  contentType: string;
  fileName?: string;
  width?: number;
  height?: number;
  durationMs?: number;
  voice?: boolean;
};

export type NetStatus = 'starting' | 'connecting' | 'online' | 'offline';
