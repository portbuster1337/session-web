import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { SessionClient } from '../client/client';
import type { Message, OutgoingFile } from '../client/types';
import { formatTimerShort } from '../client/types';
import { prepareFile, type PreparedFile, isImage, isVideo, MAX_ATTACHMENT_BYTES } from '../client/media';
import { Avatar, Confirm, Spinner, toast } from './components';
import { useClient } from './hooks';
import { MessageItem, SystemMessage, Lightbox, type LightboxItem } from './message';
import { ConversationSettings, ForwardDialog } from './dialogs';
import { formatBytes, formatDay, isGroup, snippetFor } from './util';
import { ArrowLeft, EllipsisVertical, FileText, Mic, Paperclip, SendHorizontal, Timer, Trash2, X } from './icons';

export function ConversationView(props: { client: SessionClient; convoId: string; onBack: () => void; onClosed: () => void }) {
  const { client, convoId } = props;
  useClient(client);
  const convo = client.convos.get(convoId)!;
  const msgs = client.getMessages(convoId);
  const group = isGroup(convoId);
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

  // mark as read while visible
  useEffect(() => {
    const visible = document.visibilityState === 'visible';
    if (visible && convo.unread) client.markRead(convoId);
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

  const shown = msgs.slice(-limit);
  const title = client.displayName(convoId);
  const subtitle =
    convoId === client.sessionId
      ? 'Note to Self'
      : group
        ? `${gInfo?.members ?? 0} member${gInfo?.members === 1 ? '' : 's'}${gInfo?.admin ? ' · you are an admin' : ''}`
        : client.isTyping(convoId)
          ? 'typing…'
          : convo.nickname && convo.name
            ? convo.name
            : '';
  const isRequest = !convo.approved;
  const canSend = !isRequest && !convo.blocked && !(gInfo && (gInfo.kicked || gInfo.destroyed || gInfo.pending));

  const mediaItems = useMemo(() => {
    const items: Array<LightboxItem> = [];
    for (const m of msgs) for (const a of m.attachments) if ((isImage(a.contentType) || isVideo(a.contentType)) && a.flags !== 1) items.push({ message: m, attachment: a });
    return items;
  }, [client.version, convoId]);

  return (
    <section
      class={`conversation ${dragging ? 'dragging' : ''}`}
      onDragOver={e => {
        if (!canSend) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={e => {
        if (e.target === e.currentTarget) setDragging(false);
      }}
      onDrop={e => {
        e.preventDefault();
        setDragging(false);
        if (!canSend) return;
        const files = [...(e.dataTransfer?.files ?? [])];
        if (files.length) composerRef.current?.addFiles(files);
      }}
    >
      <header class="convo-header">
        <button class="icon-btn back" aria-label="Back" onClick={props.onBack}>
          <ArrowLeft size={22} />
        </button>
        <Avatar client={client} id={convoId} name={title} size={38} />
        <div class="convo-title">
          <div class="name">{title}</div>
          {subtitle && <div class="muted small">{subtitle}</div>}
        </div>
        {convo.expirationMode !== 'off' && (
          <span class="pill" title={`Disappearing messages: ${convo.expirationMode === 'deleteAfterRead' ? 'after read' : 'after send'}`}>
            <Timer size={14} /> {formatTimerShort(convo.expirationSeconds)}
          </span>
        )}
        <button class="icon-btn" aria-label="Conversation settings" title="Settings" onClick={() => setShowSettings(true)}>
          <EllipsisVertical size={22} />
        </button>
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
        {convoId === client.sessionId && msgs.length === 0 && <div class="notice">Messages you send here are synced to your other devices.</div>}
        {!group && convoId !== client.sessionId && !convo.approvedMe && convo.approved && msgs.some(m => m.outgoing) && (
          <div class="notice">Your messages will appear as a message request until {title} replies.</div>
        )}
        {shown.map((m, i) => {
          const prev = shown[i - 1];
          const newDay = !prev || new Date(prev.sentAt).toDateString() !== new Date(m.sentAt).toDateString();
          const grouped = !!prev && !newDay && prev.author === m.author && prev.kind === 'visible' && m.sentAt - prev.sentAt < 3 * 60000;
          return (
            <div key={m.id}>
              {newDay && <div class="day-sep">{formatDay(m.sentAt)}</div>}
              {m.kind === 'visible' || m.kind === 'community-invite' ? (
                <MessageItem
                  client={client}
                  message={m}
                  grouped={grouped}
                  showAuthor={group && !m.outgoing}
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
      {isRequest ? (
        <RequestBar client={client} convoId={convoId} onDone={props.onClosed} />
      ) : convo.blocked ? (
        <div class="request-bar">
          <span>You blocked {title}.</span>
          <button class="btn outline" onClick={() => client.setBlocked(convoId, false)}>
            Unblock
          </button>
        </div>
      ) : gInfo && (gInfo.kicked || gInfo.destroyed) ? (
        <div class="request-bar">
          <span>{gInfo.destroyed ? 'This group was deleted.' : 'You are no longer a member of this group.'}</span>
          <button
            class="btn outline"
            onClick={() => {
              void client.groups.leaveGroup(convoId);
              props.onClosed();
            }}
          >
            Delete group
          </button>
        </div>
      ) : (
        <Composer client={client} convoId={convoId} quote={quote} onClearQuote={() => setQuote(null)} disabled={!canSend} apiRef={composerRef} />
      )}
      {dragging && <div class="drop-overlay">Drop files to attach</div>}
      {showSettings && <ConversationSettings client={client} convoId={convoId} onClose={() => setShowSettings(false)} onClosed={props.onClosed} />}
      {forward && <ForwardDialog client={client} message={forward} onClose={() => setForward(null)} />}
      {lightbox && <Lightbox client={client} items={lightbox.items} index={lightbox.index} onClose={() => setLightbox(null)} />}
    </section>
  );
}

function RequestBar(props: { client: SessionClient; convoId: string; onDone: () => void }) {
  const { client, convoId } = props;
  const [confirmBlock, setConfirmBlock] = useState(false);
  const group = isGroup(convoId);
  const inviter = group ? client.groups.get(convoId)?.invitedBy : convoId;
  return (
    <div class="request-bar column">
      <p class="muted small">
        {group
          ? `${inviter ? client.authorName(inviter) : 'Someone'} invited you to this group. Accept to join and see its messages.`
          : 'This person is not in your contacts. Their media is not downloaded until you accept. Replying also accepts the request.'}
      </p>
      <div class="row-center">
        <button
          class="btn primary"
          onClick={() =>
            void client.acceptRequest(convoId).catch(e => {
              toast((e as Error).message, 'error');
            })
          }
        >
          Accept
        </button>
        <button
          class="btn outline"
          onClick={() => {
            client.declineRequest(convoId);
            props.onDone();
          }}
        >
          {group ? 'Decline' : 'Delete'}
        </button>
        <button class="btn danger-outline" onClick={() => setConfirmBlock(true)}>
          Block
        </button>
      </div>
      {confirmBlock && (
        <Confirm
          title="Block?"
          text="You will no longer receive messages or invites from them."
          confirm="Block"
          danger
          onClose={() => setConfirmBlock(false)}
          onConfirm={() => {
            client.declineRequest(convoId, true);
            props.onDone();
          }}
        />
      )}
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
  disabled: boolean;
  apiRef: { current: { addFiles: (f: Array<File>) => void } | null };
}) {
  const { client, convoId } = props;
  const convo = client.convos.get(convoId)!;
  const [text, setText] = useState(convo.draft ?? '');
  const [files, setFiles] = useState<Array<Pending>>([]);
  const [preparing, setPreparing] = useState(0);
  const [recording, setRecording] = useState<{ rec: MediaRecorder; started: number; chunks: Array<Blob>; stream: MediaStream } | null>(null);
  const [recTime, setRecTime] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const addFiles = async (list: Array<File>) => {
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
    inputRef.current?.focus();
  }, [convoId, props.quote]);
  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setRecTime(Date.now() - recording.started), 250);
    return () => clearInterval(t);
  }, [recording]);

  const send = async () => {
    const body = text.trim();
    if ((!body && !files.length) || props.disabled) return;
    if (body.length > 2000) {
      toast('Messages are limited to 2000 characters', 'error');
      return;
    }
    const outgoing: Array<OutgoingFile> = files.map(f => ({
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
      await client.sendMessage(convoId, { body, files: outgoing, quote });
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  };

  const startRecording = async () => {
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
      r.stream.getTracks().forEach(t => t.stop());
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
  return (
    <div class="composer-wrap">
      {q && (
        <div class="quote-preview">
          <div class="grow">
            <div class="quote-author">{q.outgoing ? 'You' : client.authorName(q.author)}</div>
            <div class="quote-text">{snippetFor(q)}</div>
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
            <button class="icon-btn" aria-label="Attach files" title="Attach photos, videos or files" disabled={props.disabled} onClick={() => fileRef.current?.click()}>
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
            <textarea
              ref={inputRef}
              class="composer-input"
              rows={1}
              placeholder={props.disabled ? 'You cannot send messages here' : 'Message'}
              disabled={props.disabled}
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
            {text.length > 1800 && <span class={`counter ${text.length > 2000 ? 'over' : ''}`}>{2000 - text.length}</span>}
            {text.trim() || files.length ? (
              <button class="send-btn" aria-label="Send" data-testid="send" disabled={props.disabled || preparing > 0} onClick={() => void send()}>
                <SendHorizontal size={20} />
              </button>
            ) : (
              <button class="icon-btn" aria-label="Record voice message" title="Record a voice message" disabled={props.disabled} onClick={() => void startRecording()}>
                <Mic size={22} />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
