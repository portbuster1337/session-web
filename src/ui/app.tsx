import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { SessionClient } from '../client/client';
import type { Conversation } from '../client/types';
import { Avatar, ContextMenu, DialogHost, Modal, Spinner, Toasts, confirmDialog, toast, type MenuItem } from './components';
import { useClient, useMediaQuery } from './hooks';
import { ConversationView } from './conversation';
import { JoinCommunityDialog, NewConversationDialog, NewGroupDialog, SettingsDialog } from './dialogs';
import { conversationActions } from './actions';
import { previewText } from './systemText';
import { t, tStripped } from './strings';
import { isCommunityId } from '../core/sogs';
import { formatTime, isGroup } from './util';
import { ArrowLeft, Bell, BellOff, EyeOff, Globe, MessageSquarePlus, MessageSquareWarning, Pin, Plus, Timer, Users } from './icons';
import { applyTheme, onSystemThemeChange, themeForSystem } from './theme';
import { relaysFor } from './relays';
import { lockEverything, session } from './session';
import { AccountRail, AddAccountDialog, useSession } from './accounts';
import type { OpenConversation } from './platform';
import { syncDecoySettings } from '../client/accounts';

type DialogState = null | 'new' | 'group' | 'join' | 'settings' | 'name' | 'add-account';
type MenuState = { x: number; y: number; items: Array<MenuItem> } | null;

/** The open accounts: the one shown, and what is about all of them (locking, the title, notifications). */
export function Shell() {
  useSession();
  const client = session.active;

  useEffect(() => {
    // auto-lock after inactivity: the shortest time any open account asks for
    let last = Date.now();
    const bump = () => (last = Date.now());
    const events = ['mousemove', 'keydown', 'mousedown', 'touchstart', 'wheel'];
    events.forEach(e => window.addEventListener(e, bump, { passive: true }));
    const timer = setInterval(() => {
      const mins = Math.min(...[...session.clients.values()].map(c => c.settings.autoLockMinutes || Infinity));
      if (Number.isFinite(mins) && Date.now() - last > mins * 60000) lockEverything();
    }, 15000);
    const onFocus = () => session.pollAll();
    const onHide = () => void session.flushAll();
    // a notification of another account: show that account, with the conversation
    const onOpen = (e: Event) => {
      const { accountId, convoId } = (e as CustomEvent<OpenConversation>).detail;
      if (accountId === session.activeId || !session.clients.has(accountId)) return;
      session.lastOpen.set(accountId, convoId);
      session.switchTo(accountId);
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('open-conversation', onOpen);
    (window as unknown as { __lock?: () => void }).__lock = () => lockEverything();
    return () => {
      events.forEach(e => window.removeEventListener(e, bump));
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('open-conversation', onOpen);
    };
  }, []);

  useEffect(() => {
    const update = () => {
      let n = 0;
      for (const c of session.clients.values()) n += c.totalUnread();
      const title = n ? `(${n}) Session Web` : 'Session Web';
      if (document.title !== title) document.title = title;
    };
    update();
    const offs = [...session.clients.values()].map(c => c.subscribe(update));
    return () => offs.forEach(off => off());
  }, [session.version]);

  if (!client) {
    return (
      <div class="center-screen">
        <Spinner />
      </div>
    );
  }
  return <App key={client.sessionId} client={client} />;
}

/** the conversation list's width: between these, and leaving room for the conversation */
const MIN_SIDEBAR = 240;
const MAX_SIDEBAR = 720;
const DEFAULT_SIDEBAR = 360;

export function App(props: { client: SessionClient }) {
  const { client } = props;
  useClient(client);
  const { theme, primaryColor, followSystemTheme } = client.settings;

  useLayoutEffect(() => applyTheme(theme, primaryColor), [theme, primaryColor]);

  const { relayMode, customRelays } = client.settings;
  useEffect(() => {
    const t = session.transportOf(client);
    if (!t) return;
    const before = t.relayList.join('\n');
    t.setRelays(relaysFor({ relayMode, customRelays }));
    if (t.relayList.join('\n') !== before) client.pollNow();
  }, [relayMode, customRelays.join('\n')]);

  // "Auto Dark Mode": the dark or light variant of the theme, following the system (session-desktop)
  useEffect(() => {
    if (!followSystemTheme) return;
    const check = () => {
      const t = themeForSystem(client.settings.theme);
      if (t !== client.settings.theme) client.updateSettings({ theme: t });
    };
    check();
    return onSystemThemeChange(check);
  }, [client, followSystemTheme]);
  const [openId, setOpenId] = useState<string | null>(() => {
    const id = session.lastOpen.get(client.sessionId);
    return id && client.convos.has(id) ? id : null;
  });
  useEffect(() => {
    session.lastOpen.set(client.sessionId, openId);
  }, [openId]);
  // not shown any more (another account is): nothing of it is on screen
  useEffect(() => () => void (client.openConvo = null), []);
  // 'requests' is session-desktop's "Message Requests" overlay of the left pane
  const [tab, setTab] = useState<'chats' | 'requests'>(() => (openId && client.isIncomingRequest(openId) ? 'requests' : 'chats'));
  const [dialog, setDialog] = useState<DialogState>(null);
  const [query, setQuery] = useState('');
  const [menu, setMenu] = useState<MenuState>(null);
  const narrow = useMediaQuery('(max-width: 820px)');

  useEffect(() => {
    const onOpen = (e: Event) => {
      const { accountId, convoId } = (e as CustomEvent<OpenConversation>).detail;
      if (accountId !== client.sessionId) return;
      setTab(client.isIncomingRequest(convoId) ? 'requests' : 'chats');
      setOpenId(convoId);
    };
    window.addEventListener('open-conversation', onOpen);
    return () => window.removeEventListener('open-conversation', onOpen);
  }, [client]);

  // after signing in, ask for a name only if none was found in the synced profile
  useEffect(() => {
    if (!client.restoring && !client.account.displayName && dialog === null) setDialog('name');
  }, [client.restoring, client.account.displayName]);

  client.openConvo = openId;
  const chats = client.conversationList();
  const requests = client.requestList();
  const q = query.trim().toLowerCase();
  const base = tab === 'chats' ? chats : requests;
  const list = q ? base.filter(c => client.displayName(c.id).toLowerCase().includes(q) || c.id.includes(q)) : base;
  // like the official apps, the banner only shows while there are unread requests
  const unreadRequests = client.unreadRequestCount();
  const showBanner = tab === 'chats' && !q && unreadRequests > 0 && !client.settings.hideMessageRequests;

  const openMenu = (e: MouseEvent, items: Array<MenuItem>) => {
    e.preventDefault();
    if (items.length) setMenu({ x: e.clientX, y: e.clientY, items });
  };
  const closeIfOpen = (id: string) => () => setOpenId(cur => (cur === id ? null : cur));

  const showList = !narrow || !openId;
  const showConvo = !narrow || !!openId;

  // the divider between the conversation list and the conversation can be dragged
  const sidebarRef = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(client.settings.sidebarWidth || DEFAULT_SIDEBAR);
  const saveWidth = (w: number) => {
    setWidth(w);
    // the same for every open account (no jump when switching), and their decoys look the same
    for (const c of session.clients.values()) {
      if (c.settings.sidebarWidth === w) continue;
      c.updateSettings({ sidebarWidth: w });
      void syncDecoySettings(c, { sidebarWidth: w }).catch(() => undefined);
    }
  };

  return (
    <div class="app">
      {showList && <AccountRail active={client} onAdd={() => setDialog('add-account')} />}
      {showList && (
        <aside class="sidebar" ref={sidebarRef} style={narrow ? undefined : { width: `${width}px` }}>
          <header class="sidebar-header">
            {tab === 'requests' ? (
              <button class="icon-btn" aria-label="Back" data-testid="requests-back" onClick={() => setTab('chats')}>
                <ArrowLeft size={22} />
              </button>
            ) : (
              <button class="avatar-btn" onClick={() => setDialog('settings')} aria-label="Settings" title="Settings">
                <Avatar client={client} id={client.sessionId} size={36} name={client.account.displayName} />
              </button>
            )}
            <h1 class="title">{tab === 'chats' ? 'Messages' : 'Message Requests'}</h1>
            <NetDot client={client} />
            {tab === 'chats' && (
              <div class="menu-wrap">
                <NewMenu onNew={() => setDialog('new')} onGroup={() => setDialog('group')} onJoin={() => setDialog('join')} />
              </div>
            )}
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
          <nav class="convo-list" aria-label={tab === 'chats' ? 'Conversations' : 'Message Requests'}>
            {showBanner && (
              <button
                class="convo-row requests-banner"
                data-testid="message-request-banner"
                onClick={() => setTab('requests')}
                onContextMenu={e => openMenu(e, [{ key: 'hide', label: 'Hide', icon: EyeOff, onSelect: () => client.updateSettings({ hideMessageRequests: true }) }])}
              >
                <span class="req-icon">
                  <MessageSquareWarning size={20} />
                </span>
                <span class="convo-text">
                  <span class="convo-name">Message Requests</span>
                </span>
                <span class="badge">{unreadRequests}</span>
              </button>
            )}
            {tab === 'requests' && requests.length === 0 && (
              <div class="empty-list muted" data-testid="no-requests">
                {t('messageRequestsNonePending')}
              </div>
            )}
            {list.map(c => (
              <ConvoRow
                key={c.id}
                client={client}
                convo={c}
                active={c.id === openId}
                onOpen={() => setOpenId(c.id)}
                onMenu={e => openMenu(e, conversationActions(client, c.id, { inRequests: tab === 'requests', onGone: closeIfOpen(c.id) }))}
              />
            ))}
            {tab === 'requests' && requests.length > 0 && !q && (
              <div class="clear-all">
                <button
                  class="btn danger"
                  data-testid="clear-all-requests"
                  onClick={() =>
                    confirmDialog({
                      title: 'Clear All',
                      text: t('messageRequestsClearAllExplanation'),
                      confirm: 'Clear',
                      danger: true,
                      onConfirm: () => {
                        const ids = new Set(requests.map(r => r.id));
                        setOpenId(cur => (cur && ids.has(cur) ? null : cur));
                        void client.clearAllRequests().catch(e => toast((e as Error).message, 'error'));
                      },
                    })
                  }
                >
                  Clear All
                </button>
              </div>
            )}
          </nav>
        </aside>
      )}
      {!narrow && <Splitter target={sidebarRef} width={width} onDone={saveWidth} />}
      {showConvo && (
        <main class="main-pane">
          {openId && client.convos.get(openId) ? (
            <ConversationView key={openId} client={client} convoId={openId} onBack={() => setOpenId(null)} onClosed={() => setOpenId(null)} />
          ) : (
            <div class="empty-main">
              <div>
                <img src="./favicon.svg" alt="" width={72} height={72} class="dim" />
                <h2>Session Web</h2>
                {chats.length === 0 ? (
                  <>
                    <p data-testid="empty-conversation-list">{t('conversationsNone')}</p>
                    <p class="muted">{t('onboardingHitThePlusButton')}</p>
                  </>
                ) : (
                  <p class="muted">Select a conversation or start a new one.</p>
                )}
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
            setTab(client.isIncomingRequest(id) ? 'requests' : 'chats');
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
      {dialog === 'join' && (
        <JoinCommunityDialog
          client={client}
          onClose={() => setDialog(null)}
          onOpen={id => {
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
          onLock={() => lockEverything()}
          onAddAccount={() => setDialog('add-account')}
          onOpen={id => {
            setDialog(null);
            setTab('chats');
            setOpenId(id);
          }}
          onRequests={() => {
            setDialog(null);
            setOpenId(null);
            setTab('requests');
          }}
        />
      )}
      {dialog === 'name' && <DisplayNameDialog client={client} onClose={() => setDialog(null)} />}
      {dialog === 'add-account' && <AddAccountDialog client={client} onClose={() => setDialog(null)} />}
      <DialogHost />
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
      <Toasts />
    </div>
  );
}

function NetDot(props: { client: SessionClient }) {
  const s = props.client.netStatus;
  const label = s === 'online' ? 'Connected via onion routing' : s === 'offline' ? `Offline: ${props.client.lastError ?? 'network unreachable'}` : 'Connecting…';
  return <span class={`net-dot ${s}`} title={label} aria-label={label} role="img" />;
}

function NewMenu(props: { onNew: () => void; onGroup: () => void; onJoin: () => void }) {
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
            <MessageSquarePlus size={18} /> New Message
          </button>
          <button role="menuitem" onClick={props.onGroup}>
            <Users size={18} /> Create Group
          </button>
          <button role="menuitem" onClick={props.onJoin} data-testid="join-community-menu-item">
            <Globe size={18} /> {tStripped('communityJoin')}
          </button>
        </div>
      )}
    </>
  );
}

function ConvoRow(props: { client: SessionClient; convo: Conversation; active: boolean; onOpen: () => void; onMenu: (e: MouseEvent) => void }) {
  const { client, convo } = props;
  const msgs = client.getMessages(convo.id);
  const last = msgs[msgs.length - 1];
  const typing = client.isTyping(convo.id);
  const name = client.displayName(convo.id);
  const group = isGroup(convo.id);
  const community = isCommunityId(convo.id);
  const visible = !!last && last.kind === 'visible' && !last.deleted;
  let snippet = last ? previewText(client, last) : '';
  if (visible && (group || community) && !last.outgoing) snippet = `${client.authorName(last.author)}: ${snippet}`;
  if (visible && last.outgoing) snippet = `You: ${snippet}`;
  if (convo.draft) snippet = `Draft: ${convo.draft}`;
  const unread = convo.unread > 0 || !!convo.markedUnread;
  return (
    <button class={`convo-row ${props.active ? 'active' : ''} ${unread ? 'unread' : ''}`} onClick={props.onOpen} onContextMenu={props.onMenu} data-testid={`convo-${convo.id}`}>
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
          {/* session-desktop NotificationSettingIcon */}
          {convo.notify === 'disabled' && (
            <span class="inline-icon muted" title={tStripped('notificationsMuted')} data-testid="conversation-item-muted">
              <BellOff size={14} />
            </span>
          )}
          {convo.notify === 'mentions_only' && (
            <span class="inline-icon muted" title={tStripped('notificationsMentionsOnly')} data-testid="conversation-item-mentions-only">
              <Bell size={14} />
            </span>
          )}
          {convo.unread > 0 ? (
            <span class={`badge ${convo.notify === 'disabled' ? 'muted' : ''}`}>{convo.unread > 99 ? '99+' : convo.unread}</span>
          ) : convo.markedUnread ? (
            <span class="badge dot" title="Unread" />
          ) : null}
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

/**
 * The divider between the conversation list and the conversation: dragged (or moved with the arrow
 * keys) it makes one wider and the other narrower; a double click goes back to the usual width.
 */
function Splitter(props: { target: { current: HTMLElement | null }; width: number; onDone: (w: number) => void }) {
  const max = () => Math.max(MIN_SIDEBAR, Math.min(MAX_SIDEBAR, window.innerWidth - 480));
  const clamp = (w: number) => Math.round(Math.max(MIN_SIDEBAR, Math.min(max(), w)));
  const [dragging, setDragging] = useState(false);
  const set = (w: number) => {
    const el = props.target.current;
    if (el) el.style.width = `${w}px`;
  };
  return (
    <div
      class={`splitter ${dragging ? 'dragging' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the conversation list"
      aria-valuemin={MIN_SIDEBAR}
      aria-valuemax={max()}
      aria-valuenow={props.width}
      tabIndex={0}
      data-testid="sidebar-splitter"
      onPointerDown={e => {
        if (e.button !== 0) return;
        e.preventDefault();
        const el = e.currentTarget as HTMLElement;
        el.setPointerCapture(e.pointerId);
        const startX = e.clientX;
        const start = props.target.current?.getBoundingClientRect().width ?? props.width;
        let w = start;
        setDragging(true);
        document.body.classList.add('resizing');
        const move = (ev: PointerEvent) => {
          w = clamp(start + ev.clientX - startX);
          set(w);
        };
        const up = () => {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', up);
          document.body.classList.remove('resizing');
          setDragging(false);
          props.onDone(w);
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
      }}
      onKeyDown={e => {
        const step = e.shiftKey ? 64 : 16;
        const next = { ArrowLeft: props.width - step, ArrowRight: props.width + step, Home: MIN_SIDEBAR, End: max() }[e.key];
        if (next === undefined) return;
        e.preventDefault();
        const w = clamp(next);
        set(w);
        props.onDone(w);
      }}
      onDblClick={() => {
        const w = clamp(DEFAULT_SIDEBAR);
        set(w);
        props.onDone(w);
      }}
    />
  );
}
