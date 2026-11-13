import { Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { shortenId, type SessionClient } from '../client/client';
import type { Attachment, Message } from '../client/types';
import { formatTimer } from '../client/types';
import { canDisplayImage, isAudio, isImage, isVideo } from '../client/media';
import { Avatar, Confirm, ContextMenu, Modal, Popover, Spinner, anchorOf, confirmDialog, showDialog, toast, type Anchor, type MenuItem } from './components';
import { isSessionId } from '../core/keys';
import { isCommunityId } from '../core/sogs';
import { showAutoDownloadDialog, showBanDialog, showJoinCommunityInvite } from './actions';
import type { OpenConversation } from './platform';
import { systemContent } from './systemText';
import { t, tStripped } from './strings';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  CircleEllipsis,
  Copy,
  Crown,
  Download,
  Ellipsis,
  Eye,
  FileText,
  Film,
  Forward,
  Hourglass,
  Image,
  Info,
  Maximize2,
  Mic,
  Music,
  PhoneMissed,
  Play,
  RefreshCw,
  Reply,
  ShieldCheck,
  SmilePlus,
  Timer,
  Trash2,
  TriangleAlert,
  UserMinus,
  UserRoundCheck,
  UserRoundX,
  ShieldMinus,
  ShieldPlus,
  Users,
  X,
} from './icons';
import { useAttachmentUrl, useNow } from './hooks';
import { copyText, downloadBlob, extensionFor, formatBytes, formatClock, formatDuration, formatRemaining, isGroup, snippetFor } from './util';
import { MessageText } from './markdown';
import { EmojiPicker, ReactionBar } from './emoji/picker';
import { ViewableAvatar } from './viewer';
import { MemberProfileDialog } from './dialogs';
import { mosaic } from './layout';

/** a photo the browser can show, or a video: in a message's mosaic and the full-screen viewer (not voice messages) */
export function isVisualMedia(a: Attachment): boolean {
  return a.flags !== 1 && ((isImage(a.contentType) && canDisplayImage(a.contentType)) || isVideo(a.contentType));
}

export async function saveAttachment(client: SessionClient, msg: Message, a: Attachment) {
  const data = await client.getAttachmentBytes(a.id);
  if (!data) {
    toast('Download the attachment first', 'error');
    return;
  }
  downloadBlob(data, a.fileName || `session-${msg.sentAt}.${extensionFor(a.contentType)}`, a.contentType);
  client.notifyMediaSaved(msg.id);
}

function AttachmentView(props: { client: SessionClient; message: Message; att: Attachment; single: boolean; onOpen: () => void; tile?: boolean }) {
  const { client, message, att } = props;
  const url = useAttachmentUrl(client, att);
  const ct = att.contentType;
  const ready = att.local;
  const uploading = att.state === 'uploading' ? (
    <span class="upload-badge" title="Uploading…" aria-label="Uploading">
      <Spinner small />
    </span>
  ) : null;
  const voice = att.flags === 1;
  const ratio = att.width && att.height ? Math.min(Math.max(att.height / att.width, 0.3), 2) : 0.75;
  const [playFailed, setPlayFailed] = useState(false);

  if (!ready) {
    const label =
      att.state === 'downloading'
        ? 'Downloading…'
        : att.state === 'uploading'
          ? 'Uploading…'
          : att.state === 'expired'
            ? 'This file has expired'
            : att.state === 'failed'
              ? 'Download failed — tap to retry'
              : 'Tap to download';
    const canTap = att.state === 'pending' || att.state === 'failed';
    return (
      <button
        class={`att-placeholder ${isImage(ct) || isVideo(ct) ? 'media' : ''}`}
        style={(isImage(ct) || isVideo(ct)) && !props.tile ? { aspectRatio: `${1 / ratio}` } : undefined}
        disabled={!canTap}
        onClick={() => canTap && void client.downloadAttachment(message.id, att.id)}
      >
        {att.state === 'downloading' || att.state === 'uploading' ? (
          <Spinner small />
        ) : (
          <span class="att-icon">
            {att.state === 'expired' ? (
              <Hourglass size={26} />
            ) : att.state === 'failed' ? (
              <RefreshCw size={26} />
            ) : isImage(ct) ? (
              <Image size={26} />
            ) : isVideo(ct) ? (
              <Film size={26} />
            ) : isAudio(ct) ? (
              <Music size={26} />
            ) : (
              <Download size={26} />
            )}
          </span>
        )}
        <span>{label}</span>
        {att.size > 0 && <span class="muted small">{formatBytes(att.size)}</span>}
      </button>
    );
  }
  if (isImage(ct) && canDisplayImage(ct) && url) {
    return (
      <button class={`att-image ${props.single ? 'single' : ''}`} onClick={props.onOpen} aria-label="Open image">
        <img src={url} alt={att.fileName ?? 'Photo'} loading="lazy" style={att.width && att.height && !props.tile ? { aspectRatio: `${att.width} / ${att.height}` } : undefined} />
        {uploading}
      </button>
    );
  }
  if (isVideo(ct) && url && props.tile) {
    // (one of several: its first frame, which opens it full screen)
    return (
      <button class="att-image att-tile-video" onClick={props.onOpen} aria-label="Play video">
        {playFailed ? (
          <span class="att-icon">
            <Film size={26} />
          </span>
        ) : (
          <video src={url} muted preload="metadata" playsInline onError={() => setPlayFailed(true)} />
        )}
        <span class="play-badge" aria-hidden="true">
          <Play size={22} />
        </span>
        {att.durationMs ? <span class="duration-badge">{formatDuration(att.durationMs)}</span> : null}
        {uploading}
      </button>
    );
  }
  if (isVideo(ct) && url && !playFailed) {
    return (
      <div class="att-video">
        <video src={url} controls preload="metadata" playsInline onError={() => setPlayFailed(true)} />
        <button class="icon-btn expand" aria-label="Open video" onClick={props.onOpen}>
          <Maximize2 size={16} />
        </button>
      </div>
    );
  }
  if (isAudio(ct) && url) {
    return (
      <div class={`att-audio ${voice ? 'voice' : ''}`}>
        <span class="muted small with-icon">
          {voice ? <Mic size={14} /> : <Music size={14} />} {voice ? 'Voice message' : att.fileName ?? 'Audio'}
        </span>
        <audio src={url} controls preload="metadata" />
      </div>
    );
  }
  return (
    <div class="att-file">
      <span class="file-icon">
        <FileText size={26} />
      </span>
      <span class="grow">
        <span class="file-name">{att.fileName ?? `file.${extensionFor(ct)}`}</span>
        <span class="muted small">
          {formatBytes(att.size)} · {ct}
          {playFailed && ' · cannot be played in this browser'}
        </span>
      </span>
      <button class="btn ghost small" onClick={() => void saveAttachment(client, message, att)}>
        Save
      </button>
    </div>
  );
}

function ClickToTrustSender(props: { client: SessionClient; message: Message }) {
  const first = props.message.attachments[0]?.contentType ?? '';
  const fileType = isAudio(first) ? 'audio' : isImage(first) || isVideo(first) ? 'media' : 'file';
  return (
    <button class="trust-sender" data-testid="click-to-download" onClick={() => showAutoDownloadDialog(props.client, props.message.convoId)}>
      <Image size={16} />
      <span>{tStripped('attachmentsClickToDownload', { file_type: fileType })}</span>
    </button>
  );
}

/** the profile of a community member (session-desktop useShowUserDetailsCbFromMessage) */
function showMemberProfile(client: SessionClient, roomId: string, id: string) {
  showDialog(close => (
    <MemberProfileDialog
      client={client}
      roomId={roomId}
      id={id}
      onClose={close}
      onOpen={convoId => {
        close();
        window.dispatchEvent(new CustomEvent<OpenConversation>('open-conversation', { detail: { accountId: client.sessionId, convoId } }));
      }}
    />
  ));
}

/** session-desktop REACT_LIMIT: with more kinds of reactions, 4 are shown and the rest folded */
const REACT_LIMIT = 6;

type Overlay = null | { kind: 'menu'; x?: number; y?: number; anchor?: Anchor } | { kind: 'react'; anchor: Anchor } | { kind: 'picker'; anchor: Anchor };

/** session-desktop useDeleteMessagesCb: "Delete on this device only" / "Delete for everyone" (Note to Self: "on all my devices") */
function DeleteMessageDialog(props: { client: SessionClient; message: Message; onClose: () => void }) {
  const { client, message: m } = props;
  const nts = m.convoId === client.sessionId;
  const canEveryone = client.canDeleteForEveryone(m.id);
  const [choice, setChoice] = useState<'device' | 'everyone'>(canEveryone && !nts ? 'everyone' : 'device');
  return (
    <Modal title="Delete Message" onClose={props.onClose}>
      <p class="muted confirm-text">{t('deleteMessageConfirm')}</p>
      <div class="radio-list">
        <label class="radio-row">
          <input type="radio" name="delete-type" checked={choice === 'device'} onChange={() => setChoice('device')} data-testid="input-deleteMessageDeviceOnly" />
          <span>Delete on this device only</span>
        </label>
        <label class={`radio-row ${canEveryone ? '' : 'disabled'}`}>
          <input
            type="radio"
            name="delete-type"
            checked={choice === 'everyone'}
            disabled={!canEveryone}
            onChange={() => setChoice('everyone')}
            data-testid={nts ? 'input-deleteMessageDevicesAll' : 'input-deleteMessageEveryone'}
          />
          <span>{nts ? 'Delete on all my devices' : 'Delete for everyone'}</span>
        </label>
      </div>
      {!canEveryone && <p class="muted small">{t(nts ? 'deleteMessageNoteToSelfWarning' : 'deleteMessageWarning')}</p>}
      <div class="row-end">
        <button class="btn ghost" onClick={props.onClose} data-testid="confirm-cancel">
          Cancel
        </button>
        <button
          class="btn danger"
          data-testid="confirm-ok"
          onClick={() => {
            props.onClose();
            if (choice === 'device') {
              client.deleteForMe(m.id);
              toast(tStripped('deleteMessageDeleted'));
            } else {
              void client
                .deleteForEveryone(m.id)
                .then(() => toast(tStripped('deleteMessageDeleted')))
                .catch(e => toast((e as Error).message, 'error'));
            }
          }}
        >
          Delete
        </button>
      </div>
    </Modal>
  );
}

function MessageInfo(props: { client: SessionClient; message: Message; onClose: () => void }) {
  const { client, message: m } = props;
  return (
    <Modal title="Message Info" onClose={props.onClose}>
      <dl class="info-list">
        <dt>From</dt>
        <dd>
          {client.authorName(m.author)}
          <div class="mono small break selectable">{m.author}</div>
        </dd>
        <dt>Sent</dt>
        <dd>{new Date(m.sentAt).toLocaleString()}</dd>
        {!m.outgoing && (
          <>
            <dt>Received</dt>
            <dd>{new Date(m.receivedAt).toLocaleString()}</dd>
          </>
        )}
        {m.expirationMode && (
          <>
            <dt>Disappearing</dt>
            <dd>
              {formatTimer(m.expirationSeconds ?? 0)} after {m.expirationMode === 'deleteAfterRead' ? 'read' : 'send'}
              {m.expiresAt ? ` (${new Date(m.expiresAt).toLocaleString()})` : ''}
            </dd>
          </>
        )}
        {m.attachments.map(a => (
          <Fragment key={a.id}>
            <dt>Attachment</dt>
            <dd>
              {a.fileName ?? a.contentType} · {formatBytes(a.size)}
              {a.width ? ` · ${a.width}×${a.height}` : ''}
              {a.durationMs ? ` · ${formatDuration(a.durationMs)}` : ''}
            </dd>
          </Fragment>
        ))}
        {m.error && (
          <>
            <dt>Error</dt>
            <dd class="error-text">{m.error}</dd>
          </>
        )}
      </dl>
    </Modal>
  );
}

export function MessageItem(props: {
  client: SessionClient;
  message: Message;
  grouped: boolean;
  showAuthor: boolean;
  onReply: () => void;
  onForward: () => void;
  onOpenMedia: (attId: string) => void;
}) {
  const { client, message: m } = props;
  const now = useNow(m.expiresAt ? 1000 : 60000);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [info, setInfo] = useState(false);
  const [allReactions, setAllReactions] = useState(false);
  const group = isGroup(m.convoId);
  const community = isCommunityId(m.convoId);
  const role = community ? client.communities.role(m.convoId, m.author) : group && client.groups.membersOf(m.convoId).find(x => x.sessionId === m.author)?.admin ? 'admin' : null;
  const me = client.meIn(m.convoId);
  // session-desktop Mention: in communities with the shortened ID after the name
  const mention = (id: string) => {
    const r = client.mentionName(id);
    const short = shortenId(id.toLowerCase());
    return { ...r, suffix: community && !r.me && r.name !== short ? short : undefined };
  };
  const quoted = m.quote ? client.getMessages(m.convoId).find(x => x.sentAt === m.quote!.id && x.author === m.quote!.author) : undefined;
  // attachments of 1:1 chats only download once that chat is trusted ("Auto Download")
  const untrusted = !m.outgoing && m.attachments.some(a => !a.local) && !client.isTrustedForDownload(m.convoId);
  const visualMedia = untrusted ? [] : m.attachments.filter(isVisualMedia);
  const spans = mosaic(visualMedia.length);
  const others = untrusted ? [] : m.attachments.filter(a => !visualMedia.includes(a));
  // no reactions in message requests (session-desktop hasReactions)
  const canReact = client.canReact(m.convoId) && !m.deleted;
  const rowClass = `msg-row ${m.outgoing ? 'out' : 'in'} ${props.grouped ? 'grouped' : ''}`;
  const react = (emoji: string) => void client.react(m.id, emoji).catch(err => toast((err as Error).message, 'error'));

  // session-desktop MessageContextMenu (+ Forward, which the mobile apps have)
  const menuItems = (): Array<MenuItem> => {
    const del: MenuItem = { key: 'delete', label: 'Delete', icon: Trash2, danger: true, onSelect: () => setConfirmDel(true) };
    if (m.deleted) return [del];
    const items: Array<MenuItem> = [];
    if (m.outgoing && m.status === 'failed') items.push({ key: 'resend', label: 'Resend', icon: RefreshCw, onSelect: () => void client.resend(m.id) });
    if (!untrusted && m.attachments.some(a => a.local)) {
      items.push({
        key: 'save',
        label: 'Save',
        icon: Download,
        onSelect: () => {
          for (const a of m.attachments) if (a.local) void saveAttachment(client, m, a);
        },
      });
    }
    items.push({ key: 'reply', label: 'Reply', icon: Reply, onSelect: props.onReply });
    if (m.body) items.push({ key: 'copy', label: 'Copy', icon: Copy, onSelect: () => void copyText(m.body!).then(() => toast('Copied')) });
    if (m.body || m.attachments.length) items.push({ key: 'forward', label: 'Forward', icon: Forward, onSelect: props.onForward });
    items.push({ key: 'info', label: 'Info', icon: Info, onSelect: () => setInfo(true) });
    if (!m.outgoing && isSessionId(m.author)) {
      items.push({ key: 'copy-id', label: 'Copy Account ID', icon: Copy, onSelect: () => void copyText(m.author).then(() => toast('Copied')) });
    }
    // session-desktop CommunityAdminActionItems: moderators ban and unban the sender; admins also promote or demote
    if (community && !m.outgoing && client.communities.isModerator(m.convoId)) {
      items.push({ key: 'ban', label: tStripped('banUser'), icon: UserRoundX, danger: true, onSelect: () => showBanDialog(client, m.convoId, 'ban', m.author) });
      items.push({ key: 'unban', label: tStripped('banUnbanUser'), icon: UserRoundCheck, danger: true, onSelect: () => showBanDialog(client, m.convoId, 'unban', m.author) });
      if (client.communities.isAdmin(m.convoId)) {
        const isAdmin = role === 'admin';
        items.push({
          key: isAdmin ? 'remove-admin' : 'promote-admin',
          label: tStripped(isAdmin ? 'adminRemoveAsAdmin' : 'adminPromoteToAdmin'),
          icon: isAdmin ? ShieldMinus : ShieldPlus,
          danger: true,
          onSelect: () =>
            void client.communities
              .setAdmins(m.convoId, [m.author], !isAdmin)
              .then(() => toast(tStripped(isAdmin ? 'adminRemovedUser' : 'adminPromotedToAdmin', { name: client.authorName(m.author) })))
              .catch(e => toast((e as Error).message, 'error')),
        });
      }
    }
    items.push(del);
    return items;
  };
  // session-desktop MessageReactBar: the recently used reactions, and + for all emojis
  const reactionBar = canReact ? (
    <ReactionBar
      recent={client.settings.recentReactions}
      onPick={e => {
        setOverlay(null);
        react(e);
      }}
      onMore={anchor => setOverlay({ kind: 'picker', anchor })}
    />
  ) : null;

  const dialogs = (
    <>
      {overlay?.kind === 'menu' && <ContextMenu x={overlay.x} y={overlay.y} anchor={overlay.anchor} items={menuItems()} header={reactionBar} onClose={() => setOverlay(null)} />}
      {overlay?.kind === 'react' && (
        <Popover anchor={overlay.anchor} onClose={() => setOverlay(null)} class="react-popover" testId="reaction-panel">
          {reactionBar}
        </Popover>
      )}
      {overlay?.kind === 'picker' && (
        <EmojiPicker
          anchor={overlay.anchor}
          recent={client.settings.recentEmojis}
          skinTone={client.settings.emojiSkinTone}
          onSkinTone={t => client.updateSettings({ emojiSkinTone: t })}
          onPick={react}
          onClose={() => setOverlay(null)}
          label="React with an emoji"
        />
      )}
      {confirmDel &&
        (m.deleted ? (
          <Confirm
            title="Delete Message"
            text={t('deleteMessageConfirm')}
            confirm="Delete"
            danger
            onClose={() => setConfirmDel(false)}
            onConfirm={() => client.deleteForMe(m.id)}
          />
        ) : (
          <DeleteMessageDialog client={client} message={m} onClose={() => setConfirmDel(false)} />
        ))}
      {info && <MessageInfo client={client} message={m} onClose={() => setInfo(false)} />}
    </>
  );
  const onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    setOverlay({ kind: 'menu', x: e.clientX, y: e.clientY });
  };

  if (m.deleted) {
    return (
      <div class={rowClass} data-testid="message" onContextMenu={onContextMenu}>
        <div class="bubble deleted with-icon" data-testid="deleted-message">
          <Trash2 size={14} /> {t(m.deletedLocally ? 'deleteMessageDeletedLocally' : 'deleteMessageDeletedGlobally')}
        </div>
        {dialogs}
      </div>
    );
  }

  // (in communities the server says how many reacted, and lists only some of them); the most
  // frequent first (session-desktop sortedReacts)
  const reactions = Object.entries(m.reactions ?? {})
    .map(([emoji, who]) => ({ emoji, who, count: Math.max(m.reactionCounts?.[emoji] ?? 0, who.length) }))
    .filter(r => r.count > 0)
    .sort((a, b) => b.count - a.count);
  const folded = reactions.length > REACT_LIMIT && !allReactions;
  const shownReactions = folded ? reactions.slice(0, 4) : reactions;
  const reactors = (who: Array<string>, count: number) => {
    const names = who.map(w => (client.isMe(w) ? 'You' : client.authorName(w)));
    return count > names.length ? `${names.join(', ')} and ${count - names.length} other${count - names.length > 1 ? 's' : ''}` : names.join(', ');
  };
  return (
    <div class={rowClass} data-testid="message" onContextMenu={onContextMenu}>
      {(group || community) && !m.outgoing && (
        <div class="msg-avatar">
          {!props.grouped &&
            (community ? (
              // session-desktop: a community member's profile (and "Message")
              <button type="button" class="avatar-view" aria-label={`Profile of ${client.authorName(m.author)}`} data-testid="member-avatar" onClick={() => showMemberProfile(client, m.convoId, m.author)}>
                <Avatar client={client} id={m.author} size={30} name={client.authorName(m.author)} />
              </button>
            ) : (
              <ViewableAvatar client={client} id={m.author} size={30} name={client.authorName(m.author)} />
            ))}
        </div>
      )}
      <div class="msg-col">
        {props.showAuthor && !props.grouped && (
          <div class="msg-author">
            {community ? (
              <button type="button" class="link-btn author-name" onClick={() => showMemberProfile(client, m.convoId, m.author)} data-testid="member-name">
                {client.authorName(m.author)}
              </button>
            ) : (
              client.authorName(m.author)
            )}
            {role && (
              <span class="role-badge" title={community ? (role === 'admin' ? 'Community admin' : 'Community moderator') : 'Group admin'}>
                <Crown size={12} /> {role === 'admin' ? 'Admin' : 'Moderator'}
              </span>
            )}
          </div>
        )}
        {untrusted && <ClickToTrustSender client={client} message={m} />}
        <div class={`bubble ${visualMedia.length && !m.body && !others.length && !m.quote ? 'media-only' : ''} ${untrusted && !m.body && !m.quote ? 'hidden' : ''}`}>
          {m.quote && (
            <div class="quote">
              <div class="quote-author">{client.isMe(m.quote.author) ? 'You' : client.authorName(m.quote.author)}</div>
              <div class="quote-text">{quoted ? snippetFor(quoted) : 'Original message not found'}</div>
            </div>
          )}
          {visualMedia.length > 0 && (
            // every photo and video of the message (rows of one, two or three)
            <div class={`media-grid ${visualMedia.length > 1 ? 'mosaic' : ''}`} data-testid="media-grid">
              {visualMedia.map((a, i) => (
                <div class={`media-cell s${spans[i]}`} key={a.id} style={visualMedia.length > 1 ? { gridColumn: `span ${spans[i]}` } : undefined}>
                  <AttachmentView client={client} message={m} att={a} single={visualMedia.length === 1} tile={visualMedia.length > 1} onOpen={() => props.onOpenMedia(a.id)} />
                </div>
              ))}
            </div>
          )}
          {others.map(a => (
            <AttachmentView key={a.id} client={client} message={m} att={a} single onOpen={() => undefined} />
          ))}
          {m.kind === 'community-invite' && m.invite && (
            // session-desktop CommunityInvitation: joining it asks first
            <button
              class="invite-card"
              data-testid="community-invitation"
              disabled={!m.invite.url}
              onClick={() =>
                showJoinCommunityInvite(client, m.invite!, id =>
                  window.dispatchEvent(new CustomEvent<OpenConversation>('open-conversation', { detail: { accountId: client.sessionId, convoId: id } }))
                )
              }
            >
              <span class="invite-icon">
                <Users size={20} />
              </span>
              <span class="grow">
                <span class="name block">{m.invite.name || tStripped('communityUnknown')}</span>
                <span class="muted small block">{tStripped('communityInvitation')}</span>
                {m.invite.url && <span class="muted small block break mono">{m.invite.url.replace(/\?public_key=.*$/, '')}</span>}
              </span>
            </button>
          )}
          {m.body && <MessageText text={m.body} formatting={client.settings.formatting} mention={mention} />}
          <div class="meta">
            {m.expiresAt && (
              <span class="with-icon" title="Disappears in">
                <Timer size={12} /> {formatRemaining(m.expiresAt - now)}
              </span>
            )}
            <span>{formatClock(m.sentAt)}</span>
            {m.outgoing && (
              <span
                class={`status ${m.status}`}
                title={m.status === 'failed' ? 'Failed to send' : m.status === 'read' ? 'Read' : m.status === 'sending' ? 'Sending' : 'Sent'}
              >
                {m.status === 'sending' ? <CircleEllipsis size={13} /> : m.status === 'failed' ? <TriangleAlert size={13} /> : m.status === 'read' ? <Eye size={13} /> : <CircleCheck size={13} />}
              </span>
            )}
          </div>
        </div>
        {m.status === 'failed' && (
          <button class="link-btn small error-text" title={m.error} onClick={() => void client.resend(m.id)} data-testid="failed-to-send">
            Failed to send
          </button>
        )}
        {reactions.length > 0 && (
          <div class="reactions" data-testid="reactions">
            {shownReactions.map(({ emoji, who, count }) => (
              <button
                key={emoji}
                class={`reaction ${who.includes(me) ? 'mine' : ''}`}
                title={reactors(who, count)}
                disabled={!canReact}
                onClick={() => react(emoji)}
                onContextMenu={e => {
                  // session-desktop ReactListModal: moderators can clear all of one emoji
                  if (!community || !client.communities.isModerator(m.convoId)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  confirmDialog({
                    title: tStripped('clearAll'),
                    text: tStripped('emojiReactsClearAll', { emoji }),
                    confirm: tStripped('clearAll'),
                    danger: true,
                    onConfirm: () => void client.communities.clearReactions(m, emoji).catch(err => toast((err as Error).message, 'error')),
                  });
                }}
              >
                {emoji} {count > 1 ? count : ''}
              </button>
            ))}
            {folded && (
              <button class="reaction-overflow" aria-label="Show all reactions" title={`${reactions.length - 4} more`} onClick={() => setAllReactions(true)} data-testid="reactions-more">
                {reactions.slice(4, 7).map(r => (
                  <span key={r.emoji}>{r.emoji}</span>
                ))}
              </button>
            )}
          </div>
        )}
        {reactions.length > REACT_LIMIT && allReactions && (
          <button class="link-btn small show-less with-icon" onClick={() => setAllReactions(false)} data-testid="reactions-less">
            <ChevronUp size={14} /> Show Less
          </button>
        )}
      </div>
      <div class="msg-actions">
        {canReact && (
          <button
            class="icon-btn small"
            aria-label="React"
            title="React"
            onClick={e => setOverlay({ kind: 'react', anchor: anchorOf(e.currentTarget as Element) })}
          >
            <SmilePlus size={17} />
          </button>
        )}
        <button class="icon-btn small" aria-label="Reply" title="Reply" onClick={props.onReply}>
          <Reply size={17} />
        </button>
        <button class="icon-btn small" aria-label="More" title="More" onClick={e => setOverlay({ kind: 'menu', anchor: anchorOf(e.currentTarget as Element) })}>
          <Ellipsis size={17} />
        </button>
      </div>
      {dialogs}
    </div>
  );
}

function SystemIcon(props: { kind: Message['kind'] }) {
  const size = 14;
  switch (props.kind) {
    case 'expiration-update':
      return <Timer size={size} />;
    case 'call':
      return <PhoneMissed size={size} />;
    case 'media-saved':
      return <Download size={size} />;
    case 'request-accepted':
      return <ShieldCheck size={size} />;
    case 'group-invite':
    case 'group-update':
      return <Users size={size} />;
    case 'group-kicked':
    case 'group-destroyed':
      return <UserMinus size={size} />;
    default:
      return <Info size={size} />;
  }
}

export function SystemMessage(props: { client: SessionClient; message: Message }) {
  const { client, message: m } = props;
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  return (
    <div
      class="system-msg"
      data-testid={m.kind === 'request-accepted' ? 'message-request-response-message' : 'system-message'}
      onContextMenu={e => {
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      <SystemIcon kind={m.kind} />
      <span>{systemContent(client, m)}</span>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={[{ key: 'delete', label: 'Delete', icon: Trash2, danger: true, onSelect: () => setConfirmDel(true) }]}
          onClose={() => setMenu(null)}
        />
      )}
      {confirmDel && (
        <Confirm title="Delete Message" text={t('deleteMessageConfirm')} confirm="Delete" danger onClose={() => setConfirmDel(false)} onConfirm={() => client.deleteForMe(m.id)} />
      )}
    </div>
  );
}
