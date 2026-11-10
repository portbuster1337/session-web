import { useEffect, useState } from 'preact/hooks';
import type { SessionClient } from '../client/client';
import type { Attachment, Message } from '../client/types';
import { formatTimer } from '../client/types';
import { canDisplayImage, isAudio, isImage, isVideo } from '../client/media';
import { Avatar, Confirm, Modal, Spinner, toast } from './components';
import {
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock,
  Copy,
  Crown,
  Download,
  Ellipsis,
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
  UserMinus,
  Users,
  X,
} from './icons';
import { useAttachmentUrl, useNow } from './hooks';
import { copyText, downloadBlob, extensionFor, formatBytes, formatClock, formatDuration, formatRemaining, isGroup, linkify, snippetFor } from './util';

const QUICK_REACTIONS = ['😂', '🥰', '😢', '😡', '😮', '😈'];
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
          title="Open link?"
          text={`Opening links reveals your IP address to the website (it is not routed through the Session network): ${url}`}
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
  const [menu, setMenu] = useState(false);
  const [moreReacts, setMoreReacts] = useState(false);
  const [confirmDel, setConfirmDel] = useState<null | 'me' | 'everyone'>(null);
  const [info, setInfo] = useState(false);
  const group = isGroup(m.convoId);
  const authorIsAdmin = group && client.groups.membersOf(m.convoId).find(x => x.sessionId === m.author)?.admin;
  const quoted = m.quote ? client.getMessages(m.convoId).find(x => x.sentAt === m.quote!.id && x.author === m.quote!.author) : undefined;
  const visualMedia = m.attachments.filter(a => (isImage(a.contentType) || isVideo(a.contentType)) && a.flags !== 1);
  const others = m.attachments.filter(a => !visualMedia.includes(a));

  if (m.deleted) {
    return (
      <div class={`msg-row ${m.outgoing ? 'out' : 'in'} ${props.grouped ? 'grouped' : ''}`}>
        <div class="bubble deleted">This message was deleted</div>
      </div>
    );
  }

  const reactions = Object.entries(m.reactions ?? {}).filter(([, who]) => who.length);
  return (
    <div class={`msg-row ${m.outgoing ? 'out' : 'in'} ${props.grouped ? 'grouped' : ''}`} data-testid="message" onContextMenu={e => {
      e.preventDefault();
      setMenu(true);
    }}>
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
        <div class={`bubble ${visualMedia.length && !m.body && !others.length && !m.quote ? 'media-only' : ''}`}>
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
                <button class="btn ghost small" onClick={() => void copyText(m.invite!.url!).then(() => toast('Link copied'))}>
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
              <span class={`status ${m.status}`} title={m.status === 'failed' ? m.error : m.status}>
                {m.status === 'sending' ? <Clock size={13} /> : m.status === 'failed' ? <CircleAlert size={13} /> : m.status === 'read' ? <CheckCheck size={14} /> : <Check size={14} />}
              </span>
            )}
          </div>
        </div>
        {m.status === 'failed' && (
          <button class="link-btn small error-text" onClick={() => void client.resend(m.id)}>
            Failed to send — retry
          </button>
        )}
        {reactions.length > 0 && (
          <div class="reactions">
            {reactions.map(([emoji, who]) => (
              <button key={emoji} class={`reaction ${who.includes(client.sessionId) ? 'mine' : ''}`} title={who.map(w => client.authorName(w)).join(', ')} onClick={() => void client.react(m.id, emoji)}>
                {emoji} {who.length > 1 ? who.length : ''}
              </button>
            ))}
          </div>
        )}
      </div>
      <div class="msg-actions">
        <button class="icon-btn small" aria-label="React" title="React" onClick={() => setMoreReacts(!moreReacts)}>
          <SmilePlus size={17} />
        </button>
        <button class="icon-btn small" aria-label="Reply" title="Reply" onClick={props.onReply}>
          <Reply size={17} />
        </button>
        <button class="icon-btn small" aria-label="More" title="More" onClick={() => setMenu(!menu)}>
          <Ellipsis size={17} />
        </button>
      </div>
      {moreReacts && (
        <div class="react-picker" onMouseLeave={() => setMoreReacts(false)}>
          {[...QUICK_REACTIONS, ...MORE_REACTIONS].map(e => (
            <button
              key={e}
              onClick={() => {
                setMoreReacts(false);
                void client.react(m.id, e).catch(err => toast((err as Error).message, 'error'));
              }}
            >
              {e}
            </button>
          ))}
        </div>
      )}
      {menu && (
        <div class="msg-menu" role="menu" onMouseLeave={() => setMenu(false)}>
          <div class="quick-reacts">
            {QUICK_REACTIONS.map(e => (
              <button
                key={e}
                onClick={() => {
                  setMenu(false);
                  void client.react(m.id, e);
                }}
              >
                {e}
              </button>
            ))}
          </div>
          <button role="menuitem" onClick={() => (setMenu(false), props.onReply())}>
            <Reply size={16} /> Reply
          </button>
          {m.body && (
            <button role="menuitem" onClick={() => (setMenu(false), void copyText(m.body!).then(() => toast('Copied')))}>
              <Copy size={16} /> Copy text
            </button>
          )}
          {m.attachments.some(a => a.local) && (
            <button
              role="menuitem"
              onClick={() => {
                setMenu(false);
                for (const a of m.attachments) if (a.local) void saveAttachment(client, m, a);
              }}
            >
              <Download size={16} /> Save {m.attachments.length > 1 ? 'attachments' : 'attachment'}
            </button>
          )}
          <button role="menuitem" onClick={() => (setMenu(false), props.onForward())}>
            <Forward size={16} /> Forward
          </button>
          <button role="menuitem" onClick={() => (setMenu(false), setInfo(true))}>
            <Info size={16} /> Message info
          </button>
          <button role="menuitem" class="danger" onClick={() => (setMenu(false), setConfirmDel('me'))}>
            <Trash2 size={16} /> Delete for me
          </button>
          {client.canDeleteForEveryone(m.id) && (
            <button role="menuitem" class="danger" onClick={() => (setMenu(false), setConfirmDel('everyone'))}>
              <Trash2 size={16} /> Delete for everyone
            </button>
          )}
        </div>
      )}
      {confirmDel && (
        <Confirm
          title={confirmDel === 'me' ? 'Delete for me?' : 'Delete for everyone?'}
          text={confirmDel === 'me' ? 'The message is removed from this device only.' : 'The message is deleted for everyone in this conversation.'}
          confirm="Delete"
          danger
          onClose={() => setConfirmDel(null)}
          onConfirm={() => {
            if (confirmDel === 'me') client.deleteForMe(m.id);
            else void client.deleteForEveryone(m.id).catch(e => toast((e as Error).message, 'error'));
          }}
        />
      )}
      {info && (
        <Modal title="Message info" onClose={() => setInfo(false)}>
          <dl class="info-list">
            <dt>From</dt>
            <dd>
              {client.authorName(m.author)}
              <div class="mono small break">{m.author}</div>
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
              <>
                <dt>Attachment</dt>
                <dd>
                  {a.fileName ?? a.contentType} · {formatBytes(a.size)}
                  {a.width ? ` · ${a.width}×${a.height}` : ''}
                  {a.durationMs ? ` · ${formatDuration(a.durationMs)}` : ''}
                </dd>
              </>
            ))}
            {m.error && (
              <>
                <dt>Error</dt>
                <dd class="error-text">{m.error}</dd>
              </>
            )}
          </dl>
        </Modal>
      )}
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
  const who = m.outgoing ? 'You' : client.authorName(m.author);
  let text = '';
  switch (m.kind) {
    case 'expiration-update':
      text =
        !m.expirationMode || m.expirationMode === 'off' || !m.expirationSeconds
          ? `${who} turned off disappearing messages.`
          : `${who} set messages to disappear ${formatTimer(m.expirationSeconds)} after they have been ${m.expirationMode === 'deleteAfterRead' ? 'read' : 'sent'}.`;
      break;
    case 'call':
      text = `Missed call from ${who}. Calls are not supported by Session Web.`;
      break;
    case 'media-saved':
      text = `${who} saved a media item.`;
      break;
    case 'screenshot':
      text = `${who} took a screenshot.`;
      break;
    case 'request-accepted':
      text = `${who} accepted your message request.`;
      break;
    case 'group-invite':
      text = `${who} invited you to join ${m.invite?.name ? `"${m.invite.name}"` : 'a group'}.`;
      break;
    case 'group-update':
      text = `${who} ${m.body ?? 'updated the group'}.`;
      break;
    case 'group-kicked':
      text = 'You were removed from this group.';
      break;
    case 'group-destroyed':
      text = 'This group was deleted by an admin.';
      break;
    case 'unsupported':
      text = `${who} sent a message this version of Session Web cannot display.`;
      break;
    default:
      text = m.body ?? '';
  }
  return (
    <div class="system-msg" data-testid="system-message">
      <SystemIcon kind={m.kind} />
      {text}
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
