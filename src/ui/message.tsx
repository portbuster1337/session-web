import { Fragment } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { SessionClient } from '../client/client';
import type { Attachment, Message } from '../client/types';
import { formatTimer } from '../client/types';
import { canDisplayImage, isAudio, isImage, isVideo } from '../client/media';
import { Avatar, Confirm, ContextMenu, Modal, Popover, Spinner, anchorOf, toast, type Anchor, type MenuItem } from './components';
import { isSessionId } from '../core/keys';
import { showAutoDownloadDialog } from './actions';
import { systemContent } from './systemText';
import { t, tStripped } from './strings';
import {
  ChevronLeft,
  ChevronRight,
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
  RefreshCw,
  Reply,
  ShieldCheck,
  SmilePlus,
  Timer,
  Trash2,
  TriangleAlert,
  UserMinus,
  Users,
  X,
} from './icons';
import { useAttachmentUrl, useNow } from './hooks';
import { copyText, downloadBlob, extensionFor, formatBytes, formatClock, formatDuration, formatRemaining, isGroup, linkify, snippetFor } from './util';

// session-desktop DEFAULT_RECENT_REACTS
const RECENT_REACTIONS = ['😂', '🥰', '😢', '😡', '😮', '😈'];
const MORE_REACTIONS = ['👍', '👎', '❤️', '🔥', '🎉', '🙏', '👏', '😍', '🤔', '😎', '💯', '✅', '👀', '🙌', '😅', '🤣', '😭', '😬', '🤝', '💪'];

export type LightboxItem = { message: Message; attachment: Attachment };

function TextBody(props: { text: string }) {
  const [url, setUrl] = useState<string | null>(null);
  return (
    <>
      <div class="body-text">
        {linkify(props.text).map((p, i) =>
          p.url ? (
            <a
              key={i}
              href={p.url}
              rel="noopener noreferrer nofollow"
              onClick={e => {
                e.preventDefault();
                setUrl(p.url!);
              }}
            >
              {p.text}
            </a>
          ) : (
            <span key={i}>{p.text}</span>
          )
        )}
      </div>
      {url && (
        <Confirm
          title="Open URL"
          text={
            <>
              {t('urlOpenDescription', { url })}
              <br />
              <br />
              <small>Websites are not reached through the Session network: the site will see your IP address.</small>
            </>
          }
          confirm="Open"
          onClose={() => setUrl(null)}
          onConfirm={() => window.open(url, '_blank', 'noopener,noreferrer')}
        />
      )}
    </>
  );
}

async function saveAttachment(client: SessionClient, msg: Message, a: Attachment) {
  const data = await client.getAttachmentBytes(a.id);
  if (!data) {
    toast('Download the attachment first', 'error');
    return;
  }
  downloadBlob(data, a.fileName || `session-${msg.sentAt}.${extensionFor(a.contentType)}`, a.contentType);
  client.notifyMediaSaved(msg.id);
}

function AttachmentView(props: { client: SessionClient; message: Message; att: Attachment; single: boolean; onOpen: () => void }) {
  const { client, message, att } = props;
  const url = useAttachmentUrl(client, att);
  const ct = att.contentType;
  const ready = att.state === 'ready' && att.local;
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
        style={isImage(ct) || isVideo(ct) ? { aspectRatio: `${1 / ratio}` } : undefined}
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
        <img src={url} alt={att.fileName ?? 'Photo'} loading="lazy" style={att.width && att.height ? { aspectRatio: `${att.width} / ${att.height}` } : undefined} />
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

type Overlay = null | { kind: 'menu'; x?: number; y?: number; anchor?: Anchor } | { kind: 'react'; anchor: Anchor };

function ReactionPanel(props: { anchor: Anchor; onPick: (emoji: string) => void; onClose: () => void }) {
  return (
    <Popover anchor={props.anchor} onClose={props.onClose} class="react-panel" testId="reaction-panel">
      {[...RECENT_REACTIONS, ...MORE_REACTIONS].map(e => (
        <button
          key={e}
          onClick={() => {
            props.onClose();
            props.onPick(e);
          }}
        >
          {e}
        </button>
      ))}
    </Popover>
  );
}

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
  const group = isGroup(m.convoId);
  const authorIsAdmin = group && client.groups.membersOf(m.convoId).find(x => x.sessionId === m.author)?.admin;
  const quoted = m.quote ? client.getMessages(m.convoId).find(x => x.sentAt === m.quote!.id && x.author === m.quote!.author) : undefined;
  // attachments of 1:1 chats only download once that chat is trusted ("Auto Download")
  const untrusted = !m.outgoing && m.attachments.some(a => !a.local) && !client.isTrustedForDownload(m.convoId);
  const visualMedia = untrusted ? [] : m.attachments.filter(a => (isImage(a.contentType) || isVideo(a.contentType)) && a.flags !== 1);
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
    items.push(del);
    return items;
  };
  const quickReactions = canReact ? (
    <div class="quick-reacts">
      {RECENT_REACTIONS.map(e => (
        <button
          key={e}
          onClick={() => {
            setOverlay(null);
            react(e);
          }}
        >
          {e}
        </button>
      ))}
    </div>
  ) : null;

  const dialogs = (
    <>
      {overlay?.kind === 'menu' && <ContextMenu x={overlay.x} y={overlay.y} anchor={overlay.anchor} items={menuItems()} header={quickReactions} onClose={() => setOverlay(null)} />}
      {overlay?.kind === 'react' && <ReactionPanel anchor={overlay.anchor} onPick={react} onClose={() => setOverlay(null)} />}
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

  const reactions = Object.entries(m.reactions ?? {}).filter(([, who]) => who.length);
  return (
    <div class={rowClass} data-testid="message" onContextMenu={onContextMenu}>
      {group && !m.outgoing && <div class="msg-avatar">{!props.grouped && <Avatar client={client} id={m.author} size={30} name={client.authorName(m.author)} />}</div>}
      <div class="msg-col">
        {props.showAuthor && !props.grouped && (
          <div class="msg-author">
            {client.authorName(m.author)}
            {authorIsAdmin && (
              <span class="role-badge" title="Group admin">
                <Crown size={12} /> Admin
              </span>
            )}
          </div>
        )}
        {untrusted && <ClickToTrustSender client={client} message={m} />}
        <div class={`bubble ${visualMedia.length && !m.body && !others.length && !m.quote ? 'media-only' : ''} ${untrusted && !m.body && !m.quote ? 'hidden' : ''}`}>
          {m.quote && (
            <div class="quote">
              <div class="quote-author">{m.quote.author === client.sessionId ? 'You' : client.authorName(m.quote.author)}</div>
              <div class="quote-text">{quoted ? snippetFor(quoted) : 'Original message not found'}</div>
            </div>
          )}
          {visualMedia.length > 0 && (
            <div class={`media-grid n${Math.min(visualMedia.length, 4)}`}>
              {visualMedia.slice(0, 4).map((a, i) => (
                <div class="media-cell" key={a.id}>
                  <AttachmentView client={client} message={m} att={a} single={visualMedia.length === 1} onOpen={() => props.onOpenMedia(a.id)} />
                  {i === 3 && visualMedia.length > 4 && (
                    <button class="more-overlay" onClick={() => props.onOpenMedia(a.id)}>
                      +{visualMedia.length - 4}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {others.map(a => (
            <AttachmentView key={a.id} client={client} message={m} att={a} single onOpen={() => undefined} />
          ))}
          {m.kind === 'community-invite' && m.invite && (
            <div class="invite-card">
              <div class="name with-icon">
                <Users size={16} /> {m.invite.name}
              </div>
              <div class="muted small">Community invitation — communities are not supported by this web client yet.</div>
              {m.invite.url && (
                <button class="btn ghost small" onClick={() => void copyText(m.invite!.url!).then(() => toast('Copied'))}>
                  Copy link
                </button>
              )}
            </div>
          )}
          {m.body && <TextBody text={m.body} />}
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
          <div class="reactions">
            {reactions.map(([emoji, who]) => (
              <button
                key={emoji}
                class={`reaction ${who.includes(client.sessionId) ? 'mine' : ''}`}
                title={who.map(w => (w === client.sessionId ? 'You' : client.authorName(w))).join(', ')}
                disabled={!canReact}
                onClick={() => react(emoji)}
              >
                {emoji} {who.length > 1 ? who.length : ''}
              </button>
            ))}
          </div>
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

export function Lightbox(props: { client: SessionClient; items: Array<LightboxItem>; index: number; onClose: () => void }) {
  const [i, setI] = useState(props.index);
  const item = props.items[i];
  const url = useAttachmentUrl(props.client, item?.attachment);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') props.onClose();
      if (e.key === 'ArrowLeft') setI(x => Math.max(0, x - 1));
      if (e.key === 'ArrowRight') setI(x => Math.min(props.items.length - 1, x + 1));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  if (!item) return null;
  const a = item.attachment;
  return (
    <div class="lightbox" onMouseDown={e => e.target === e.currentTarget && props.onClose()} role="dialog" aria-label="Media viewer">
      <div class="lb-top">
        <span>
          {props.client.authorName(item.message.author)} · {new Date(item.message.sentAt).toLocaleString()}
        </span>
        <span class="grow" />
        <button class="icon-btn" aria-label="Save" title="Save" onClick={() => void saveAttachment(props.client, item.message, a)}>
          <Download size={20} />
        </button>
        <button class="icon-btn" aria-label="Close" onClick={props.onClose}>
          <X size={22} />
        </button>
      </div>
      <div class="lb-content">
        {!url ? (
          a.state === 'ready' ? <Spinner /> : <button class="btn primary" onClick={() => void props.client.downloadAttachment(item.message.id, a.id)}>Download</button>
        ) : isVideo(a.contentType) ? (
          <video src={url} controls autoPlay playsInline />
        ) : (
          <img src={url} alt="" />
        )}
      </div>
      {i > 0 && (
        <button class="lb-nav prev" aria-label="Previous" onClick={() => setI(i - 1)}>
          <ChevronLeft size={32} />
        </button>
      )}
      {i < props.items.length - 1 && (
        <button class="lb-nav next" aria-label="Next" onClick={() => setI(i + 1)}>
          <ChevronRight size={32} />
        </button>
      )}
    </div>
  );
}
