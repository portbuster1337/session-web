// Settings → Security: duress passwords, and the made-up chats of decoy accounts.
import { useEffect, useReducer, useState } from 'preact/hooks';
import type { SessionClient } from '../client/client';
import { PasswordInUseError } from '../core/vault';
import { isSessionId } from '../core/keys';
import { addDecoy, addWipePassword, listDuress, openDecoy, removeDuress, type DecoyEntry, type DuressEntry } from '../client/accounts';
import { Avatar, Modal, Spinner, confirmDialog, passwordStrength, toast } from './components';
import { formatTime, shortId } from './util';
import { MessageText } from './markdown';
import { MessagesSquare, Plus, ShieldAlert, Trash2, VenetianMask, X } from './icons';

const pad = (n: number) => String(n).padStart(2, '0');
/** for <input type="datetime-local"> (local time, minutes) */
function toLocalInput(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fromLocalInput(v: string) {
  const ms = new Date(v).getTime();
  return Number.isFinite(ms) ? ms : Date.now();
}

export function DuressSection(props: { client: SessionClient }) {
  const { client } = props;
  const [entries, setEntries] = useState<Array<DuressEntry> | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<DecoyEntry | null>(null);
  const reload = () =>
    void listDuress(client)
      .then(setEntries)
      .catch(e => toast((e as Error).message, 'error'));
  useEffect(reload, [client]);

  const remove = (e: DuressEntry) =>
    confirmDialog({
      title: 'Remove duress password?',
      text:
        e.kind === 'decoy'
          ? `The decoy account “${e.name}” and its chats are deleted from this browser, and its password stops working.`
          : 'This password stops working.',
      confirm: 'Remove',
      danger: true,
      onConfirm: () =>
        void removeDuress(client, e.id)
          .then(() => {
            toast('Duress password removed');
            reload();
          })
          .catch(err => toast((err as Error).message, 'error')),
    });

  return (
    <section class="settings-section" data-testid="duress-passwords">
      <h3 class="with-icon">
        <ShieldAlert size={18} /> Duress passwords
      </h3>
      <p class="muted small">
        For when someone forces you to unlock Session Web. A duress password is entered like your app password, and nothing on the screen shows that it was
        one.
      </p>
      <ul class="feature-list small">
        <li>
          <strong>Delete chats</strong> deletes all chats of this account, in this browser and on the Session network, then opens the account as usual.
          Afterwards it works like a normal password and is no longer listed here.
        </li>
        <li>
          <strong>Decoy account</strong> opens a separate account with chats you make up. They are only stored in this browser and never sent. This account
          stays hidden.
        </li>
      </ul>
      {entries === null ? (
        <Spinner small />
      ) : entries.length === 0 ? (
        <p class="muted small">No duress passwords.</p>
      ) : (
        <div class="duress-list">
          {entries.map(e => (
            <div class="member-row" key={e.id} data-testid="duress-entry">
              <span class="duress-icon">{e.kind === 'wipe' ? <Trash2 size={18} /> : <VenetianMask size={18} />}</span>
              <span class="grow">
                {e.kind === 'wipe' ? 'Delete chats' : `Decoy account: ${e.name}`}
                <small class="muted block">
                  {e.kind === 'decoy' ? `${shortId(e.accountId)} · ` : ''}added {new Date(e.createdAt).toLocaleDateString()}
                </small>
              </span>
              {e.kind === 'decoy' && (
                <button class="btn ghost small with-icon" data-testid="edit-decoy-chats" onClick={() => setEditing(e)}>
                  <MessagesSquare size={16} /> Chats
                </button>
              )}
              <button class="btn ghost small" onClick={() => remove(e)}>
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
      <button class="btn outline with-icon" data-testid="add-duress" onClick={() => setAdding(true)}>
        <Plus size={16} /> Add duress password
      </button>
      {adding && (
        <AddDuressDialog
          client={client}
          onClose={() => setAdding(false)}
          onAdded={e => {
            setAdding(false);
            reload();
            toast('Duress password added');
            if (e.kind === 'decoy') setEditing(e);
          }}
        />
      )}
      {editing && <DecoyChatsDialog client={client} entry={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

function AddDuressDialog(props: { client: SessionClient; onClose: () => void; onAdded: (e: DuressEntry) => void }) {
  const [kind, setKind] = useState<'decoy' | 'wipe'>('decoy');
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const strength = passwordStrength(pw);
  const ok = pw.length >= 8 && pw === pw2 && (kind === 'wipe' || !!name.trim());
  return (
    <Modal title="Add duress password" onClose={() => !busy && props.onClose()}>
      <form
        onSubmit={async e => {
          e.preventDefault();
          if (!ok || busy) return;
          setBusy(true);
          setError(null);
          await new Promise(r => setTimeout(r, 30));
          try {
            props.onAdded(kind === 'wipe' ? await addWipePassword(props.client, pw) : await addDecoy(props.client, pw, name));
          } catch (err) {
            setError(err instanceof PasswordInUseError ? err.message : `Could not add it: ${(err as Error).message}`);
            setBusy(false);
          }
        }}
      >
        <div class="radio-list">
          <label class="radio-row">
            <input type="radio" name="duress-kind" checked={kind === 'decoy'} onChange={() => setKind('decoy')} data-testid="duress-kind-decoy" />
            <span>
              Open a decoy account
              <small class="muted block">A separate account with chats you make up.</small>
            </span>
          </label>
          <label class="radio-row">
            <input type="radio" name="duress-kind" checked={kind === 'wipe'} onChange={() => setKind('wipe')} data-testid="duress-kind-wipe" />
            <span>
              Delete my chats
              <small class="muted block">Deletes all chats here and on the Session network, then opens this account.</small>
            </span>
          </label>
        </div>
        {kind === 'decoy' && (
          <input
            class="input"
            maxLength={100}
            placeholder="Display name of the decoy account"
            value={name}
            onInput={e => setName((e.target as HTMLInputElement).value)}
            data-testid="decoy-name"
          />
        )}
        <input
          class="input"
          type="password"
          autoComplete="new-password"
          placeholder="Duress password (min. 8 characters)"
          value={pw}
          onInput={e => setPw((e.target as HTMLInputElement).value)}
          data-testid="duress-password"
        />
        <div class="strength">
          <div class={`bar s${strength.score}`} />
          {pw && <span class="muted small">{strength.label}</span>}
        </div>
        <input
          class="input"
          type="password"
          autoComplete="new-password"
          placeholder="Confirm duress password"
          value={pw2}
          onInput={e => setPw2((e.target as HTMLInputElement).value)}
          data-testid="duress-password2"
        />
        {pw2 && pw !== pw2 && <div class="error-text">Passwords do not match</div>}
        {error && <div class="error-text">{error}</div>}
        <p class="muted small">It has to be different from the app passwords of the accounts in this browser.</p>
        <div class="row-end">
          <button class="btn primary" disabled={!ok || busy} data-testid="duress-add">
            {busy ? (
              <>
                <Spinner small /> Encrypting…
              </>
            ) : (
              'Add'
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** The made-up chats of a decoy account: contacts with a name, and messages from both sides. */
export function DecoyChatsDialog(props: { client: SessionClient; entry: DecoyEntry; onClose: () => void }) {
  const [decoy, setDecoy] = useState<SessionClient | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const [sel, setSel] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [text, setText] = useState('');
  const [fromMe, setFromMe] = useState(false);
  const [when, setWhen] = useState(() => toLocalInput(Date.now() - 2 * 3600_000));

  useEffect(() => {
    let opened: SessionClient | null = null;
    let closed = false;
    openDecoy(props.client, props.entry.id)
      .then(c => {
        if (closed) void c.lock();
        else {
          opened = c;
          setDecoy(c);
        }
      })
      .catch(e => setError((e as Error).message));
    // locking writes the last changes and forgets the decoy's keys
    return () => {
      closed = true;
      if (opened) void opened.lock();
    };
  }, [props.client, props.entry.id]);
  useEffect(() => decoy?.subscribe(() => rerender(0)), [decoy]);

  const save = () => void decoy?.flush().catch(e => toast((e as Error).message, 'error'));
  const chats = decoy
    ? [...decoy.convos.values()].filter(c => isSessionId(c.id) && c.id !== decoy.sessionId && c.active).sort((a, b) => b.lastActivity - a.lastActivity)
    : [];
  const current = decoy && sel ? decoy.convos.get(sel) : undefined;
  const msgs = decoy && current ? decoy.getMessages(current.id).filter(m => m.kind === 'visible') : [];
  const name = current?.name ?? '';

  return (
    <Modal title="Decoy chats" onClose={props.onClose} wide class="decoy-dialog">
      <p class="muted small">
        Chats of the decoy account <strong>{props.entry.name}</strong> ({shortId(props.entry.accountId)}). They are only stored in this browser, exactly like
        real chats; nothing is sent to anyone.
      </p>
      {error && <p class="error-text">{error}</p>}
      {!decoy && !error && <Spinner />}
      {decoy && (
        <div class="decoy-layout">
          <div class="decoy-list">
            {chats.map(c => (
              <button key={c.id} class={`decoy-chat ${c.id === sel ? 'active' : ''}`} onClick={() => setSel(c.id)} data-testid="decoy-chat">
                <Avatar client={decoy} id={c.id} size={30} name={c.name} />
                <span class="grow">{c.name}</span>
                <small class="muted">{decoy.getMessages(c.id).filter(m => m.kind === 'visible').length}</small>
              </button>
            ))}
            <form
              class="decoy-new"
              onSubmit={e => {
                e.preventDefault();
                if (!newName.trim()) return;
                const id = decoy.addLocalContact(newName);
                setNewName('');
                setSel(id);
                save();
              }}
            >
              <input class="input" maxLength={100} placeholder="Contact name" value={newName} onInput={e => setNewName((e.target as HTMLInputElement).value)} data-testid="decoy-contact-name" />
              <button class="btn outline small with-icon" disabled={!newName.trim()} data-testid="decoy-new-chat">
                <Plus size={16} /> New chat
              </button>
            </form>
          </div>
          <div class="decoy-pane">
            {!current ? (
              <p class="muted">{chats.length ? 'Select a chat.' : 'Start with a new chat: enter the name of the contact.'}</p>
            ) : (
              <>
                <div class="decoy-head">
                  <input
                    class="input"
                    maxLength={100}
                    value={name}
                    aria-label="Contact name"
                    onChange={e => {
                      decoy.renameLocalContact(current.id, (e.target as HTMLInputElement).value);
                      save();
                    }}
                  />
                  <button
                    class="btn ghost small danger-text with-icon"
                    onClick={() =>
                      confirmDialog({
                        title: 'Delete chat?',
                        text: `The chat with ${name} is deleted from the decoy account.`,
                        confirm: 'Delete',
                        danger: true,
                        onConfirm: () => {
                          decoy.forgetConversation(current.id);
                          setSel(null);
                          save();
                        },
                      })
                    }
                  >
                    <Trash2 size={16} /> Delete chat
                  </button>
                </div>
                <div class="decoy-messages" data-testid="decoy-messages">
                  {msgs.length === 0 && <p class="muted small">No messages yet.</p>}
                  {msgs.map(m => (
                    <div class={`msg-row ${m.outgoing ? 'out' : 'in'}`} key={m.id}>
                      <div class="bubble">
                        <MessageText text={m.body ?? ''} formatting={decoy.settings.formatting} />
                        <div class="decoy-time">{formatTime(m.sentAt)}</div>
                      </div>
                      <button
                        class="icon-btn small"
                        aria-label="Delete message"
                        onClick={() => {
                          decoy.removeMessage(m.id);
                          save();
                        }}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                </div>
                <form
                  class="decoy-compose"
                  onSubmit={e => {
                    e.preventDefault();
                    if (!text.trim()) return;
                    try {
                      const at = fromLocalInput(when);
                      decoy.addLocalMessage(current.id, { outgoing: fromMe, body: text, sentAt: at });
                      setText('');
                      setFromMe(!fromMe);
                      setWhen(toLocalInput(Math.min(Date.now(), at + 3 * 60_000)));
                      save();
                    } catch (err) {
                      toast((err as Error).message, 'error');
                    }
                  }}
                >
                  <div class="seg" role="radiogroup" aria-label="From">
                    <label class={!fromMe ? 'active' : ''}>
                      <input type="radio" name="decoy-from" checked={!fromMe} onChange={() => setFromMe(false)} data-testid="decoy-from-them" /> {name || 'Them'}
                    </label>
                    <label class={fromMe ? 'active' : ''}>
                      <input type="radio" name="decoy-from" checked={fromMe} onChange={() => setFromMe(true)} data-testid="decoy-from-me" /> Me
                    </label>
                  </div>
                  <input
                    class="input"
                    type="datetime-local"
                    aria-label="Sent at"
                    max={toLocalInput(Date.now())}
                    value={when}
                    onInput={e => setWhen((e.target as HTMLInputElement).value)}
                  />
                  <textarea
                    class="input grow"
                    rows={2}
                    maxLength={2000}
                    placeholder="Message (formatting like **bold** works)"
                    value={text}
                    onInput={e => setText((e.target as HTMLTextAreaElement).value)}
                    data-testid="decoy-message-input"
                  />
                  <button class="btn primary" disabled={!text.trim()} data-testid="decoy-add-message">
                    Add
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
