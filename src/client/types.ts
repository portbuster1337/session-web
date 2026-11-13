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
  /** 'group' for 03-prefixed closed groups, 'community' for rooms of community servers (client/communities.ts) */
  type?: 'private' | 'group' | 'community';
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
  /** started by us or has had messages (session-desktop: activeAt) */
  active?: boolean;
  /** media and files from this 1:1 chat download automatically (session-desktop: isTrustedForAttachmentDownload) */
  autoDownload?: boolean;
  /** marked unread by the user, or a pending group invite */
  markedUnread?: boolean;
  /** session-desktop triggerNotificationsFor (kept on this device): 'all' when not set */
  notify?: NotifySetting;
  /**
   * a conversation with someone met in a community, by their blinded ID (15…): the server whose
   * inbox carries it, and the community it was started from (session-desktop originConversationID)
   */
  blindedServer?: { base: string; pubkey: string; origin?: string };
};

/** session-desktop ConversationNotificationSetting */
export type NotifySetting = 'all' | 'mentions_only' | 'disabled';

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
  | 'group-update'
  | 'group-kicked'
  | 'group-destroyed'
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
  /** emoji -> session ids that reacted (in communities: blinded IDs, as many as the server lists) */
  reactions?: Record<string, Array<string>>;
  /** communities: how many reacted with each emoji (the server lists only some of them) */
  reactionCounts?: Record<string, number>;
  /** communities: the message's ID on the server */
  serverId?: number;
  status?: 'sending' | 'sent' | 'failed' | 'read';
  error?: string;
  hash?: string;
  expirationMode?: ExpirationMode;
  expirationSeconds?: number;
  expiresAt?: number;
  deleted?: boolean;
  /** "Delete on this device only": shown as "This message was deleted on this device" */
  deletedLocally?: boolean;
  invite?: { name: string; url?: string };
  /** group change notices (rendered with the official wording) */
  update?: { type: 'added' | 'removed' | 'promoted' | 'left' | 'name' | 'avatar'; ids?: Array<string>; name?: string };
};

/** session-desktop themes (ts/themes/constants/colors.tsx) */
export type ThemeId = 'classic-dark' | 'classic-light' | 'ocean-dark' | 'ocean-light';
export type PrimaryColor = 'green' | 'blue' | 'yellow' | 'pink' | 'purple' | 'orange' | 'red';

/**
 * How the browser reaches the network (a Wisp relay): 'auto' is the relay of this computer when
 * the app is served by server/relay.mjs, else the public relays.
 */
export type RelayMode = 'auto' | 'public' | 'local' | 'custom';

export type Settings = {
  relayMode: RelayMode;
  /** wss:// relays, tried in order ('custom') */
  customRelays: Array<string>;
  /** show Markdown formatting in messages (core/markdown.ts) */
  formatting: boolean;
  /** Appearance (session-desktop: theme, primary color, "Auto Dark Mode") */
  theme: ThemeId;
  primaryColor: PrimaryColor;
  followSystemTheme: boolean;
  readReceipts: boolean;
  typingIndicators: boolean;
  stripMetadata: boolean;
  notifications: boolean;
  notificationContent: 'none' | 'name' | 'message';
  autoLockMinutes: number;
  /** the "Message Requests" banner was hidden (it comes back with the next new request) */
  hideMessageRequests: boolean;
  /** the reactions offered first, most recent first (session-desktop recent_reactions) */
  recentReactions: Array<string>;
  /** recently used emojis, first in the emoji picker */
  recentEmojis: Array<string>;
  /** the emoji picker's skin tone (0: default, 1-5: light to dark) */
  emojiSkinTone: number;
  /** listed in the account sidebar of the other accounts of this browser (client/session.ts) */
  listWithOtherAccounts: boolean;
  /** the width of the conversation list, in pixels */
  sidebarWidth: number;
  /** "Community Message Requests" (session-desktop hasBlindedMsgRequestsEnabled; synced in UserProfile) */
  communityMessageRequests: boolean;
};

/** session-desktop DEFAULT_RECENT_REACTS */
export const DEFAULT_RECENT_REACTIONS = ['😂', '🥰', '😢', '😡', '😮', '😈'];

export const DEFAULT_SETTINGS: Settings = {
  relayMode: 'auto',
  customRelays: [],
  formatting: true,
  theme: 'classic-dark',
  primaryColor: 'green',
  followSystemTheme: false,
  readReceipts: false,
  typingIndicators: false,
  hideMessageRequests: false,
  stripMetadata: true,
  notifications: false,
  notificationContent: 'none',
  autoLockMinutes: 30,
  recentReactions: DEFAULT_RECENT_REACTIONS,
  recentEmojis: [],
  emojiSkinTone: 0,
  listWithOtherAccounts: true,
  sidebarWidth: 360,
  communityMessageRequests: false,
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

/**
 * Disappearing message timers offered by the official clients
 * (session-desktop ts/session/disappearing_messages/timerOptions.ts, production values).
 */
export const DISAPPEAR_AFTER_READ_OPTIONS = [300, 3600, 43200, 86400, 604800, 1209600];
export const DISAPPEAR_AFTER_SEND_OPTIONS = [43200, 86400, 604800, 1209600];
export const DEFAULT_DISAPPEAR_AFTER_READ = 43200;
export const DEFAULT_DISAPPEAR_AFTER_SEND = 86400;

export function formatTimer(seconds: number): string {
  if (!seconds) return 'Off';
  const units: Array<[number, string, string]> = [
    [1209600 / 2, 'week', 'weeks'],
    [86400, 'day', 'days'],
    [3600, 'hour', 'hours'],
    [60, 'minute', 'minutes'],
    [1, 'second', 'seconds'],
  ];
  for (const [n, one, many] of units) {
    if (seconds >= n && seconds % n === 0) {
      const v = seconds / n;
      return `${v} ${v === 1 ? one : many}`;
    }
  }
  return `${seconds} seconds`;
}

export function formatTimerShort(seconds: number): string {
  if (seconds >= 604800 && seconds % 604800 === 0) return `${seconds / 604800}w`;
  if (seconds >= 86400 && seconds % 86400 === 0) return `${seconds / 86400}d`;
  if (seconds >= 3600 && seconds % 3600 === 0) return `${seconds / 3600}h`;
  if (seconds >= 60 && seconds % 60 === 0) return `${seconds / 60}m`;
  return `${seconds}s`;
}
