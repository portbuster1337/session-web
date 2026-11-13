import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { SessionClient } from '../client/client';
import type { Message, OutgoingFile } from '../client/types';
import { formatTimerShort } from '../client/types';
import { prepareFile, type PreparedFile, isImage, isVideo, MAX_ATTACHMENT_BYTES } from '../client/media';
import { Avatar, Spinner, anchorOf, confirmDialog, toast, type Anchor } from './components';
import { EmojiPicker } from './emoji/picker';
import { useClient } from './hooks';
import { MessageItem, SystemMessage, isVisualMedia, saveAttachment } from './message';
import { Lightbox, ViewableAvatar, type LightboxItem } from './viewer';
import { ConversationSettings, ForwardDialog } from './dialogs';
import { acceptRequest, showDeclineDialog, showUnblockDialog } from './actions';
import { previewText } from './systemText';
import { t, tStripped } from './strings';
import { formatBytes, formatDay, isGroup } from './util';
import { isBlindedId, isCommunityId } from '../core/sogs';
import { ArrowLeft, EllipsisVertical, FileText, Mic, Paperclip, SendHorizontal, Smile, Timer, Trash2, X } from './icons';

export function ConversationView(props: { client: SessionClient; convoId: string; onBack: () => void; onClosed: () => void }) {
  const { client, convoId } = props;
  useClient(client);
  const convo = client.convos.get(convoId)!;
  const msgs = client.getMessages(convoId);
  const group = isGroup(convoId);
  const community = isCommunityId(convoId);
  const room = community ? client.communities.get(convoId) : undefined;
  const gInfo = group ? client.groups.describe(convoId) : null;
  const [showSettings, setShowSettings] = useState(false);
  const [quote, setQuote] = useState<Message | null>(null);
  const [forward, setForward] = useState<Message | null>(null);
  const [lightbox, setLightbox] = useState<{ items: Array<LightboxItem>; index: number } | null>(null);
  const [limit, setLimit] = useState(150);
  const [dragging, setDragging] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const composerRef = useRef<{ addFiles: (f: Array<File>) => void } | null>(null);

  // mark as read while visible (also clears "Mark unread")
  useEffect(() => {
    const visible = document.visibilityState === 'visible';
    if (visible && (convo.unread || convo.markedUnread)) client.markRead(convoId);
  });
  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && client.markRead(convoId);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [convoId]);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  });

  const incoming = client.isIncomingRequest(convoId);
  const outgoing = client.isOutgoingRequest(convoId);
  const blocked = convo.blocked;
  const shown = msgs.slice(-limit);
  const title = client.displayName(convoId);
  // like session-desktop, no subtitle (and no settings for outgoing requests) while a request is pending
  const showSubtitle = !incoming && !outgoing && !blocked;
  const subtitle = !showSubtitle
    ? ''
    : community
      ? room?.activeUsers !== undefined
        ? tStripped(room.activeUsers === 1 ? 'membersActiveOne' : 'membersActiveOther', { count: room.activeUsers })
        : ''
      : group
      ? `${gInfo?.members ?? 0} member${gInfo?.members === 1 ? '' : 's'}${gInfo?.admin ? ' · you are an admin' : ''}`
      : client.isTyping(convoId)
        ? 'typing…'
        : convo.nickname && convo.name
          ? convo.name
          : '';
  const canWrite = !(gInfo && (gInfo.kicked || gInfo.destroyed));
  const canAttach = client.canSendAttachments(convoId);
  // a community without the write permission, or someone of one who takes no message requests: the
  // composer stays, disabled (session-desktop permissionsWriteCommunity, messageRequestsTurnedOff)
  const blinded = isBlindedId(convoId);
  const readOnly = (community || blinded) && !client.canWrite(convoId);

  // every photo and video of the conversation, in order (also those still downloading), except
  // those of messages whose media is only downloaded after "Click to download media"
  const mediaItems = useMemo(() => {
    const items: Array<LightboxItem> = [];
    const trusted = client.isTrustedForDownload(convoId);
    for (const m of msgs) {
      if (m.deleted || (!m.outgoing && !trusted && m.attachments.some(a => !a.local))) continue;
      for (const a of m.attachments) if (isVisualMedia(a)) items.push({ message: m, attachment: a });
    }
    return items;
  }, [client.version, convoId]);

  return (
    <section
      class={`conversation ${dragging ? 'dragging' : ''}`}
      onDragOver={e => {
        if (!canWrite || blocked || readOnly) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={e => {
        if (e.target === e.currentTarget) setDragging(false);
      }}
      onDrop={e => {
        e.preventDefault();
        setDragging(false);
        if (!canWrite || blocked || readOnly) return;
        const files = [...(e.dataTransfer?.files ?? [])];
        if (files.length) composerRef.current?.addFiles(files);
      }}
    >
      <header class="convo-header">
        <button class="icon-btn back" aria-label="Back" onClick={props.onBack}>
          <ArrowLeft size={22} />
        </button>
        <ViewableAvatar client={client} id={convoId} name={title} size={38} />
        <div class="convo-title">
          <div class="name" data-testid="conversation-title">
            {title}
          </div>
          {subtitle && <div class="muted small">{subtitle}</div>}
        </div>
        {showSubtitle && convo.expirationMode !== 'off' && (
          <span class="pill" title={`Disappearing messages: ${convo.expirationMode === 'deleteAfterRead' ? 'after read' : 'after send'}`}>
            <Timer size={14} /> {formatTimerShort(convo.expirationSeconds)}
          </span>
        )}
        {!outgoing && (
          <button class="icon-btn" aria-label="Conversation settings" title="Settings" onClick={() => setShowSettings(true)}>
            <EllipsisVertical size={22} />
          </button>
        )}
      </header>
      <div
        class="messages"
        ref={listRef}
        onScroll={e => {
          const el = e.currentTarget as HTMLDivElement;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {msgs.length > shown.length && (
          <button class="btn ghost small center" onClick={() => setLimit(limit + 150)}>
            Load earlier messages
          </button>
        )}
        <EmptyNotice client={client} convoId={convoId} />
        {shown.map((m, i) => {
          const prev = shown[i - 1];
          const newDay = !prev || new Date(prev.sentAt).toDateString() !== new Date(m.sentAt).toDateString();
          const grouped = !!prev && !newDay && prev.author === m.author && prev.kind === 'visible' && m.sentAt - prev.sentAt < 3 * 60000;
          return (
            <div key={m.id} class="msg-wrap">
              {newDay && <div class="day-sep">{formatDay(m.sentAt)}</div>}
              {m.kind === 'visible' || m.kind === 'community-invite' ? (
                <MessageItem
                  client={client}
                  message={m}
                  grouped={grouped}
                  showAuthor={(group || community) && !m.outgoing}
                  onReply={() => setQuote(m)}
                  onForward={() => setForward(m)}
                  onOpenMedia={att => {
                    const idx = mediaItems.findIndex(x => x.attachment.id === att);
                    if (idx >= 0) setLightbox({ items: mediaItems, index: idx });
                  }}
                />
              ) : (
                <SystemMessage client={client} message={m} />
              )}
            </div>
          );
        })}
        {client.isTyping(convoId) && (
          <div class="typing-bubble" aria-label="typing">
            <span />
            <span />
            <span />
          </div>
        )}
      </div>
      <RequestBar client={client} convoId={convoId} onGone={props.onClosed} />
      {!canWrite ? (
        <div class="request-bar column">
          <p class="muted small">{gInfo?.destroyed ? t('groupDeletedMemberDescription', { group_name: title }) : t('groupRemovedYou', { group_name: title })}</p>
          <button
            class="btn danger"
            onClick={() =>
              confirmDialog({
                title: 'Delete Group',
                text: t('groupDeleteDescriptionMember', { group_name: title }),
                confirm: 'Delete Group',
                danger: true,
                onConfirm: () => {
                  props.onClosed();
                  void client.groups.leaveGroup(convoId);
                },
              })
            }
          >
            Delete Group
          </button>
        </div>
      ) : (
        <Composer
          client={client}
          convoId={convoId}
          quote={quote}
          onClearQuote={() => setQuote(null)}
          blocked={blocked}
          readOnly={readOnly}
          readOnlyText={blinded ? tStripped('messageRequestsTurnedOff', { name: title }) : undefined}
          canAttach={canAttach}
          apiRef={composerRef}
        />
      )}
      {dragging && <div class="drop-overlay">Drop files to attach</div>}
      {showSettings && <ConversationSettings client={client} convoId={convoId} onClose={() => setShowSettings(false)} onClosed={props.onClosed} />}
      {forward && <ForwardDialog client={client} message={forward} onClose={() => setForward(null)} />}
      {lightbox && (
        <Lightbox
          client={client}
          items={lightbox.items}
          index={lightbox.index}
          onClose={() => setLightbox(null)}
          onSave={it => void saveAttachment(client, it.message, it.attachment)}
        />
      )}
    </section>
  );
}

/** session-desktop NoMessageInConversation / InvitedToGroup (SubtleNotification.tsx) */
function EmptyNotice(props: { client: SessionClient; convoId: string }) {
  const { client, convoId } = props;
  if (client.getMessages(convoId).length) return null;
  const name = client.displayName(convoId);
  let text;
  let testId = 'empty-conversation-control-message';
  if (isGroup(convoId)) {
    const g = client.groups.get(convoId);
    if (g?.invitePending) {
      testId = 'group-invite-control-message';
      const admin = !!g.adminSeed;
      const inviter = g.invitedBy;
      text = inviter
        ? t(admin ? 'groupInviteReinvite' : 'messageRequestGroupInvite', { name: client.authorName(inviter), group_name: name })
        : admin
          ? t('groupInviteReinviteYou', { group_name: name })
          : t('groupInviteYou');
    } else if (g?.destroyed) text = t('groupDeletedMemberDescription', { group_name: name });
    else if (g?.kicked) text = t('groupRemovedYou', { group_name: name });
    else text = t('groupNoMessages', { group_name: name });
  } else if (convoId === client.sessionId) {
    text = t('noteToSelfEmpty');
  } else if (isCommunityId(convoId)) {
    text = t('conversationsEmpty', { conversation_name: name });
  } else if (isBlindedId(convoId) && !client.communities.takesRequests(convoId)) {
    // session-desktop useGetMessageDetailsForNoMessages: privateBlindedAndBlockingMsgReqs
    text = t('messageRequestsTurnedOff', { name });
  } else if (client.isIncomingRequest(convoId)) {
    return null;
  } else {
    text = t('groupNoMessages', { group_name: name });
  }
  return (
    <div class="notice" data-testid={testId}>
      {text}
    </div>
  );
}

/** session-desktop ConversationMessageRequestButtons */
function RequestBar(props: { client: SessionClient; convoId: string; onGone: () => void }) {
  const { client, convoId } = props;
  const group = isGroup(convoId);
  const incoming = client.isIncomingRequest(convoId);
  const outgoing = client.isOutgoingRequest(convoId);
  if (client.isFriend(convoId) || (group && !client.groups.get(convoId)?.invitePending) || (!incoming && !outgoing)) return null;
  const msgs = client.getMessages(convoId);
  if (!incoming) {
    // outgoing request: we can only send text until they accept
    if (group || msgs.some(m => !m.outgoing && m.kind === 'visible')) return null;
    return (
      <div class="request-bar">
        <p class="muted small" data-testid="outgoing-request-explanation">
          {t('messageRequestPendingDescription')}
        </p>
      </div>
    );
  }
  const explanation = group ? t('messageRequestGroupInviteDescription') : msgs.some(m => m.outgoing) ? null : t('messageRequestsAcceptDescription');
  return (
    <div class="request-bar column" data-testid="message-request-bar">
      <button class="link-btn danger-text block-link" data-testid="decline-and-block-message-request" onClick={() => showDeclineDialog(client, convoId, true, props.onGone)}>
        Block
      </button>
      {explanation && (
        <p class="muted small" data-testid={group ? 'group-request-explanation' : 'conversation-request-explanation'}>
          {explanation}
        </p>
      )}
      <div class="row-center">
        <button class="btn primary" data-testid="accept-message-request" onClick={() => acceptRequest(client, convoId)}>
          Accept
        </button>
        <button class="btn danger" data-testid="delete-message-request" onClick={() => showDeclineDialog(client, convoId, false, props.onGone)}>
          Delete
        </button>
      </div>
    </div>
  );
}

type Pending = PreparedFile & { key: string; previewUrl?: string };

function pickVoiceMime(): string | undefined {
  const prefs = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/aac', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm'];
  return prefs.find(t => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t));
}

function Composer(props: {
  client: SessionClient;
  convoId: string;
  quote: Message | null;
  onClearQuote: () => void;
  blocked: boolean;
  readOnly?: boolean;
  readOnlyText?: string;
  canAttach: boolean;
  apiRef: { current: { addFiles: (f: Array<File>) => void } | null };
}) {
  const { client, convoId } = props;
  const community = isCommunityId(convoId);
  const convo = client.convos.get(convoId)!;
  const [text, setText] = useState(convo.draft ?? '');
  const [files, setFiles] = useState<Array<Pending>>([]);
  const [preparing, setPreparing] = useState(0);
  const [recording, setRecording] = useState<{ rec: MediaRecorder; started: number; chunks: Array<Blob>; stream: MediaStream } | null>(null);
  const [recTime, setRecTime] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [emojiAt, setEmojiAt] = useState<Anchor | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disabled = props.blocked || !!props.readOnly;

  const addFiles = async (list: Array<File>) => {
    if (disabled) return;
    if (!props.canAttach) {
      // session-desktop pushNoMediaUntilApproved
      toast(community ? 'This community does not allow attachments' : tStripped('messageRequestPendingDescription'), 'error');
      return;
    }
    for (const f of list) {
      if (f.size > MAX_ATTACHMENT_BYTES) {
        toast(`"${f.name}" is too large (max 10 MB)`, 'error');
        continue;
      }
      setPreparing(n => n + 1);
      try {
        const p = await prepareFile(f, { stripMetadata: client.settings.stripMetadata });
        const previewUrl = isImage(p.contentType) || isVideo(p.contentType) ? URL.createObjectURL(new Blob([p.data as BlobPart], { type: p.contentType })) : undefined;
        setFiles(prev => [...prev, { ...p, key: `${Date.now()}-${Math.random()}`, previewUrl }].slice(0, 32));
      } catch (e) {
        toast((e as Error).message, 'error');
      } finally {
        setPreparing(n => n - 1);
      }
    }
  };
  props.apiRef.current = { addFiles: f => void addFiles(f) };

  useEffect(() => () => files.forEach(f => f.previewUrl && URL.revokeObjectURL(f.previewUrl)), []);
  useEffect(() => {
    if (!disabled) inputRef.current?.focus();
  }, [convoId, props.quote]);
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setRecTime(Date.now() - recording.started), 250);
    return () => clearInterval(timer);
  }, [recording]);

  const send = async () => {
    const body = text.trim();
    if ((!body && !files.length) || disabled) return;
    if (body.length > 2000) {
      toast('Messages are limited to 2000 characters', 'error');
      return;
    }
    const outgoingFiles: Array<OutgoingFile> = files.map(f => ({
      data: f.data,
      contentType: f.contentType,
      fileName: f.fileName,
      width: f.width,
      height: f.height,
      durationMs: f.durationMs,
    }));
    const quote = props.quote ? { id: props.quote.sentAt, author: props.quote.author } : null;
    setText('');
    files.forEach(f => f.previewUrl && URL.revokeObjectURL(f.previewUrl));
    setFiles([]);
    props.onClearQuote();
    client.setDraft(convoId, '');
    client.userTyping(convoId, false);
    try {
      await client.sendMessage(convoId, { body, files: outgoingFiles, quote });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const startRecording = async () => {
    if (!props.canAttach) {
      toast(community ? 'This community does not allow attachments' : tStripped('messageRequestDisabledToastVoiceMessages'), 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickVoiceMime();
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: Array<Blob> = [];
      rec.ondataavailable = e => e.data.size && chunks.push(e.data);
      rec.start(250);
      setRecording({ rec, started: Date.now(), chunks, stream });
      setRecTime(0);
    } catch {
      toast('Microphone access was denied', 'error');
    }
  };

  const stopRecording = (sendIt: boolean) => {
    const r = recording;
    if (!r) return;
    setRecording(null);
    r.rec.onstop = async () => {
      r.stream.getTracks().forEach(tr => tr.stop());
      if (!sendIt) return;
      const type = (r.rec.mimeType || 'audio/webm').split(';')[0];
      const blob = new Blob(r.chunks, { type });
      if (blob.size < 500) return;
      const data = new Uint8Array(await blob.arrayBuffer());
      try {
        await client.sendMessage(convoId, {
          files: [{ data, contentType: type, fileName: `voice-message.${type === 'audio/mp4' ? 'm4a' : type === 'audio/ogg' ? 'ogg' : 'webm'}`, voice: true, durationMs: Date.now() - r.started }],
        });
      } catch (e) {
        toast((e as Error).message, 'error');
      }
    };
    r.rec.stop();
  };

  const q = props.quote;
  const attachTitle = props.canAttach ? 'Attach photos, videos or files' : community ? 'This community does not allow attachments' : tStripped('messageRequestPendingDescription');
  return (
    <div class="composer-wrap">
      {q && (
        <div class="quote-preview">
          <div class="grow">
            <div class="quote-author">{q.outgoing || client.isMe(q.author) ? 'You' : client.authorName(q.author)}</div>
            <div class="quote-text">{previewText(client, q)}</div>
          </div>
          <button class="icon-btn" aria-label="Cancel reply" onClick={props.onClearQuote}>
            <X size={18} />
          </button>
        </div>
      )}
      {(files.length > 0 || preparing > 0) && (
        <div class="pending-files">
          {files.map(f => (
            <div class="pending-file" key={f.key} title={f.notes.join(', ')}>
              {f.previewUrl && isImage(f.contentType) ? (
                <img src={f.previewUrl} alt="" />
              ) : f.previewUrl && isVideo(f.contentType) ? (
                <video src={f.previewUrl} muted />
              ) : (
                <span class="file-icon">
                  <FileText size={22} />
                </span>
              )}
              <span class="pf-name">{f.fileName ?? f.contentType}</span>
              <span class="pf-size">{formatBytes(f.data.length)}</span>
              <button
                class="pf-remove"
                aria-label="Remove attachment"
                onClick={() => {
                  if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
                  setFiles(list => list.filter(x => x.key !== f.key));
                }}
              >
                <X size={14} />
              </button>
            </div>
          ))}
          {preparing > 0 && (
            <div class="pending-file">
              <Spinner small />
            </div>
          )}
        </div>
      )}
      <div class="composer">
        {recording ? (
          <>
            <button class="icon-btn" aria-label="Cancel recording" onClick={() => stopRecording(false)}>
              <Trash2 size={20} />
            </button>
            <div class="recording grow">
              <span class="rec-dot" /> Recording {Math.floor(recTime / 1000 / 60)}:{String(Math.floor(recTime / 1000) % 60).padStart(2, '0')}
            </div>
            <button class="send-btn" aria-label="Send voice message" onClick={() => stopRecording(true)}>
              <SendHorizontal size={20} />
            </button>
          </>
        ) : (
          <>
            <button class="icon-btn" aria-label="Attach files" title={attachTitle} disabled={disabled || !props.canAttach} data-testid="attachments-button" onClick={() => fileRef.current?.click()}>
              <Paperclip size={22} />
            </button>
            <input
              ref={fileRef}
              type="file"
              multiple
              hidden
              data-testid="file-input"
              onChange={e => {
                const input = e.target as HTMLInputElement;
                void addFiles([...(input.files ?? [])]);
                input.value = '';
              }}
            />
            <div class="composer-input-wrap grow">
              <textarea
                ref={inputRef}
                class="composer-input"
                rows={1}
                placeholder={props.blocked ? tStripped('blockBlockedDescription') : props.readOnly ? (props.readOnlyText ?? tStripped('permissionsWriteCommunity')) : 'Message'}
                disabled={disabled}
                value={text}
                maxLength={2000}
                data-testid="composer"
                onInput={e => {
                  const v = (e.target as HTMLTextAreaElement).value;
                  setText(v);
                  client.setDraft(convoId, v);
                  if (v) {
                    client.userTyping(convoId, true);
                    if (typingTimer.current) clearTimeout(typingTimer.current);
                    typingTimer.current = setTimeout(() => client.userTyping(convoId, false), 4000);
                  }
                  const el = e.target as HTMLTextAreaElement;
                  el.style.height = 'auto';
                  el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                    e.preventDefault();
                    void send();
                  }
                }}
                onPaste={e => {
                  const pasted = [...(e.clipboardData?.files ?? [])];
                  if (pasted.length) {
                    e.preventDefault();
                    void addFiles(pasted);
                  }
                }}
              />
              {props.blocked && (
                // session-desktop BlockedOverlayOnCompositionBox: clicking offers to unblock
                <button class="composer-blocked-overlay" aria-label="Unblock" onClick={() => showUnblockDialog(client, convoId)} />
              )}
            </div>
            <button
              class="icon-btn"
              aria-label="Emoji"
              title="Emoji"
              disabled={disabled}
              data-testid="emoji-button"
              onClick={e => setEmojiAt(emojiAt ? null : anchorOf(e.currentTarget as Element))}
            >
              <Smile size={22} />
            </button>
            {emojiAt && (
              <EmojiPicker
                anchor={emojiAt}
                recent={client.settings.recentEmojis}
                skinTone={client.settings.emojiSkinTone}
                onSkinTone={t => client.updateSettings({ emojiSkinTone: t })}
                onClose={() => setEmojiAt(null)}
                onPick={emoji => {
                  // where the cursor was (a text field keeps its selection while it does not have the focus)
                  const el = inputRef.current;
                  const start = el?.selectionStart ?? text.length;
                  const end = el?.selectionEnd ?? text.length;
                  const v = text.slice(0, start) + emoji + text.slice(end);
                  if (v.length > 2000) return;
                  setText(v);
                  client.setDraft(convoId, v);
                  client.usedEmoji(emoji);
                  requestAnimationFrame(() => {
                    el?.focus();
                    el?.setSelectionRange(start + emoji.length, start + emoji.length);
                  });
                }}
              />
            )}
            {text.length > 1800 && <span class={`counter ${text.length > 2000 ? 'over' : ''}`}>{2000 - text.length}</span>}
            {text.trim() || files.length ? (
              <button class="send-btn" aria-label="Send" data-testid="send" disabled={disabled || preparing > 0} onClick={() => void send()}>
                <SendHorizontal size={20} />
              </button>
            ) : (
              <button class="icon-btn" aria-label="Record voice message" title={props.canAttach ? 'Record a voice message' : attachTitle} disabled={disabled || !props.canAttach} onClick={() => void startRecording()}>
                <Mic size={22} />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
