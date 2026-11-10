import { useEffect, useMemo, useState } from 'preact/hooks';
import type { SessionClient } from '../client/client';
import type { Conversation } from '../client/types';
import { Avatar, Modal, Toasts, toast } from './components';
import { useClient, useMediaQuery, revokeAllObjectUrls } from './hooks';
import { ConversationView } from './conversation';
import { NewConversationDialog, NewGroupDialog, SettingsDialog } from './dialogs';
import { formatTime, isGroup, snippetFor } from './util';
import { ArrowLeft, Mail, MessageSquarePlus, Pin, Plus, Timer, Users } from './icons';

type DialogState = null | 'new' | 'group' | 'settings' | 'name';

export function App(props: { client: SessionClient; onLock: () => void }) {
  const { client } = props;
  useClient(client);
  const [openId, setOpenId] = useState<string | null>(null);
  const [tab, setTab] = useState<'chats' | 'requests'>('chats');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [query, setQuery] = useState('');
  const narrow = useMediaQuery('(max-width: 820px)');

  useEffect(() => {
    document.title = client.totalUnread() ? `(${client.totalUnread()}) Session Web` : 'Session Web';
  });

  useEffect(() => {
    const onOpen = (e: Event) => setOpenId((e as CustomEvent<string>).detail);
    window.addEventListener('open-conversation', onOpen);
    const onFocus = () => client.pollNow();
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('open-conversation', onOpen);
      window.removeEventListener('focus', onFocus);
    };
  }, [client]);

  // auto-lock after inactivity
  useEffect(() => {
    let last = Date.now();
    const bump = () => (last = Date.now());
    const events = ['mousemove', 'keydown', 'mousedown', 'touchstart', 'wheel'];
    events.forEach(e => window.addEventListener(e, bump, { passive: true }));
    const t = setInterval(() => {
      const mins = client.settings.autoLockMinutes;
      if (mins > 0 && Date.now() - last > mins * 60000) props.onLock();
    }, 15000);
    return () => {
      events.forEach(e => window.removeEventListener(e, bump));
      clearInterval(t);
    };
  }, [client]);

  // after signing in, ask for a name only if none was found in the synced profile
  useEffect(() => {
    if (!client.restoring && !client.account.displayName && dialog === null) setDialog('name');
  }, [client.restoring, client.account.displayName]);

  client.openConvo = openId;
  const chats = client.conversationList();
  const requests = client.requestList();
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = tab === 'chats' ? chats : requests;
    if (!q) return base;
    return base.filter(c => client.displayName(c.id).toLowerCase().includes(q) || c.id.includes(q));
  }, [client.version, tab, query]);

  const showList = !narrow || !openId;
  const showConvo = !narrow || !!openId;

  return (
    <div class="app">
      {showList && (
        <aside class="sidebar">
          <header class="sidebar-header">
            <button class="avatar-btn" onClick={() => setDialog('settings')} aria-label="Settings" title="Settings">
              <Avatar client={client} id={client.sessionId} size={36} name={client.account.displayName || 'You'} />
            </button>
            <h1 class="title">{tab === 'chats' ? 'Messages' : 'Message requests'}</h1>
            <NetDot client={client} />
            <div class="menu-wrap">
              <NewMenu onNew={() => setDialog('new')} onGroup={() => setDialog('group')} />
            </div>
          </header>
          <div class="search">
            <input class="input" type="search" placeholder="Search" value={query} onInput={e => setQuery((e.target as HTMLInputElement).value)} aria-label="Search conversations" />
          </div>
          {client.restoring && (
            <div class="banner info">
              <span class="spinner small" /> Restoring your account from the Session network…
            </div>
          )}
          {client.configNotice() && <div class="banner muted small">{client.configNotice()}</div>}
          {tab === 'chats' && requests.length > 0 && (
            <button class="requests-row" onClick={() => setTab('requests')}>
              <span class="req-icon">
                <Mail size={20} />
              </span>
              <span class="grow">Message requests</span>
              <span class="badge">{requests.length}</span>
            </button>
          )}
          {tab === 'requests' && (
            <button class="requests-row back" onClick={() => setTab('chats')}>
              <ArrowLeft size={18} /> Back to messages
            </button>
          )}
          <nav class="convo-list" aria-label="Conversations">
            {list.length === 0 && (
              <div class="empty-list muted">
                {tab === 'chats' ? (
                  <>
                    <p>No conversations yet.</p>
                    <button class="btn primary" onClick={() => setDialog('new')}>
                      Start a conversation
                    </button>
                  </>
                ) : (
                  <p>No pending requests.</p>
                )}
              </div>
            )}
            {list.map(c => (
              <ConvoRow key={c.id} client={client} convo={c} active={c.id === openId} onOpen={() => setOpenId(c.id)} />
            ))}
          </nav>
        </aside>
      )}
      {showConvo && (
        <main class="main-pane">
          {openId && client.convos.get(openId) ? (
            <ConversationView key={openId} client={client} convoId={openId} onBack={() => setOpenId(null)} onClosed={() => setOpenId(null)} />
          ) : (
            <div class="empty-main">
              <div>
                <img src="./favicon.svg" alt="" width={72} height={72} class="dim" />
                <h2>Session Web</h2>
                <p class="muted">Select a conversation or start a new one.</p>
                <p class="muted small">Your Account ID</p>
                <p class="mono small break selectable">{client.sessionId}</p>
              </div>
            </div>
          )}
        </main>
      )}
      {dialog === 'new' && (
        <NewConversationDialog
          client={client}
          onClose={() => setDialog(null)}
          onOpen={id => {
            setDialog(null);
            setTab('chats');
            setOpenId(id);
          }}
        />
      )}
      {dialog === 'group' && (
        <NewGroupDialog
          client={client}
          onClose={() => setDialog(null)}
          onCreated={id => {
            setDialog(null);
            setTab('chats');
            setOpenId(id);
          }}
        />
      )}
      {dialog === 'settings' && (
        <SettingsDialog
          client={client}
          onClose={() => setDialog(null)}
          onLock={props.onLock}
          onOpen={id => {
            setDialog(null);
            setOpenId(id);
          }}
        />
      )}
      {dialog === 'name' && <DisplayNameDialog client={client} onClose={() => setDialog(null)} />}
      <Toasts />
    </div>
  );
}

function NetDot(props: { client: SessionClient }) {
  const s = props.client.netStatus;
  const label = s === 'online' ? 'Connected via onion routing' : s === 'offline' ? `Offline: ${props.client.lastError ?? 'network unreachable'}` : 'Connecting…';
  return <span class={`net-dot ${s}`} title={label} aria-label={label} role="img" />;
}

function NewMenu(props: { onNew: () => void; onGroup: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    setTimeout(() => document.addEventListener('click', close, { once: true }));
    return () => document.removeEventListener('click', close);
  }, [open]);
  return (
    <>
      <button class="icon-btn accent" aria-label="New" title="New" onClick={() => setOpen(!open)}>
        <Plus size={22} />
      </button>
      {open && (
        <div class="dropdown" role="menu">
          <button role="menuitem" onClick={props.onNew}>
            <MessageSquarePlus size={18} /> New message
          </button>
          <button role="menuitem" onClick={props.onGroup}>
            <Users size={18} /> Create group
          </button>
        </div>
      )}
    </>
  );
}

function ConvoRow(props: { client: SessionClient; convo: Conversation; active: boolean; onOpen: () => void }) {
  const { client, convo } = props;
  const msgs = client.getMessages(convo.id);
  const last = msgs[msgs.length - 1];
  const typing = client.isTyping(convo.id);
  const name = client.displayName(convo.id);
  const group = isGroup(convo.id);
  let snippet = last ? snippetFor(last) : convo.id === client.sessionId ? 'Notes, links and files just for you' : '';
  if (last && group && !last.outgoing && last.kind === 'visible') snippet = `${client.authorName(last.author)}: ${snippet}`;
  if (last && last.outgoing && last.kind === 'visible') snippet = `You: ${snippet}`;
  if (convo.draft) snippet = `Draft: ${convo.draft}`;
  return (
    <button class={`convo-row ${props.active ? 'active' : ''} ${convo.unread ? 'unread' : ''}`} onClick={props.onOpen} data-testid={`convo-${convo.id.slice(0, 10)}`}>
      <Avatar client={client} id={convo.id} name={name} size={46} />
      <span class="convo-text">
        <span class="convo-top">
          <span class="convo-name">
            {convo.priority > 0 && (
              <span class="inline-icon" title="Pinned">
                <Pin size={14} />
              </span>
            )}
            {name}
            {group && <span class="tag">Group</span>}
          </span>
          <span class="convo-time">{last ? formatTime(last.sentAt) : ''}</span>
        </span>
        <span class="convo-bottom">
          <span class={`convo-snippet ${typing ? 'typing' : ''}`}>{typing ? 'typing…' : snippet}</span>
          {convo.expirationMode !== 'off' && (
            <span class="inline-icon muted" title="Disappearing messages">
              <Timer size={14} />
            </span>
          )}
          {convo.unread > 0 && <span class="badge">{convo.unread > 99 ? '99+' : convo.unread}</span>}
        </span>
      </span>
    </button>
  );
}

function DisplayNameDialog(props: { client: SessionClient; onClose: () => void }) {
  const [name, setName] = useState('');
  return (
    <Modal title="Pick your display name" onClose={props.onClose}>
      <p class="muted">No display name was found for this account. Choose one — it is sent along with your messages.</p>
      <form
        onSubmit={e => {
          e.preventDefault();
          try {
            props.client.setDisplayName(name);
            props.onClose();
          } catch (err) {
            toast((err as Error).message, 'error');
          }
        }}
      >
        <input class="input" maxLength={100} value={name} onInput={e => setName((e.target as HTMLInputElement).value)} placeholder="Display name" />
        <div class="row-end">
          <button class="btn primary" disabled={!name.trim()}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function lockAndReload(client: SessionClient) {
  void client.lock().finally(() => {
    revokeAllObjectUrls();
    location.reload();
  });
}
