// The account sidebar (like Telegram's): every account of the session (client/session.ts), the open
// ones with their unread messages, the locked ones opened with their app password right here; and
// adding an account without leaving the app.
import { useEffect, useReducer, useState } from 'preact/hooks';
import type { SessionClient } from '../client/client';
import type { AccountTile } from '../client/session';
import type { Settings } from '../client/types';
import { Avatar, ContextMenu, Modal, Popover, Spinner, toast, type Anchor, type MenuItem } from './components';
import { useCachedUrl, useClient, useClients } from './hooks';
import { EyeOff, Lock, LockKeyhole, Plus } from './icons';
import { CreateAccountForm, OpenAccountForm, SignInForm } from './onboarding';
import { lockEverything, session } from './session';
import { avatarColor, getInitials } from './util';
import { WrongPasswordError } from '../core/vault';

/** Re-render when the session changes (accounts opened, switched, listed). */
export function useSession() {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => session.subscribe(() => force(0)), []);
  return session.version;
}

/** what an account added from another one starts out with: the same appearance, connection and lock */
function startLike(c: SessionClient): Partial<Settings> {
  const s = c.settings;
  return {
    theme: s.theme,
    primaryColor: s.primaryColor,
    followSystemTheme: s.followSystemTheme,
    formatting: s.formatting,
    relayMode: s.relayMode,
    customRelays: [...s.customRelays],
    sidebarWidth: s.sidebarWidth,
    notifications: s.notifications,
    notificationContent: s.notificationContent,
    autoLockMinutes: s.autoLockMinutes,
    emojiSkinTone: s.emojiSkinTone,
  };
}

function unread(c: SessionClient) {
  return c.totalUnread() + c.unreadRequestCount();
}

/** A locked account's picture: the copy that an open account keeps, or its initials. */
function ListedAvatar(props: { tile: AccountTile; size: number }) {
  const { tile, size } = props;
  const url = useCachedUrl(tile.avatar ? `listed:${tile.id}:${tile.avatar}` : null, () => session.listedPicture(tile.id), 'image/webp');
  const label = getInitials(tile.name || tile.id);
  return (
    <div class="avatar" style={{ width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * ((label?.length ?? 0) > 1 ? 0.4 : 0.5))}px` }} aria-hidden="true">
      {url ? (
        <img src={url} alt="" draggable={false} />
      ) : (
        <span class="avatar-fallback" style={{ background: avatarColor(tile.id) }}>
          {label}
        </span>
      )}
    </div>
  );
}

function TileAvatar(props: { tile: AccountTile; size: number }) {
  const c = props.tile.client;
  return c ? <Avatar client={c} id={c.sessionId} size={props.size} name={c.account.displayName} /> : <ListedAvatar tile={props.tile} size={props.size} />;
}

export function AccountRail(props: { active: SessionClient; onAdd: () => void }) {
  useSession();
  const tiles = session.tiles();
  useClients(tiles.flatMap(t => (t.client ? [t.client] : [])));
  const [unlocking, setUnlocking] = useState<{ tile: AccountTile; anchor: Anchor } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: Array<MenuItem> } | null>(null);
  const anchor = (el: Element): Anchor => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  };
  return (
    <nav class="account-rail" aria-label="Accounts" data-testid="account-rail">
      <div class="rail-list">
        {tiles.map(tile => {
          const active = tile.id === props.active.sessionId;
          const n = tile.client && !active ? unread(tile.client) : 0;
          const name = tile.client ? tile.client.account.displayName : tile.name;
          const label = `${name || 'Account'}${tile.client ? '' : ' (locked)'}${n ? `, ${n} unread` : ''}`;
          return (
            <button
              key={tile.id}
              type="button"
              class={`rail-account ${active ? 'active' : ''} ${tile.client ? '' : 'locked'}`}
              title={label}
              aria-label={label}
              aria-current={active ? 'true' : undefined}
              data-testid={`rail-account-${tile.id}`}
              onClick={e => (tile.client ? session.switchTo(tile.id) : setUnlocking({ tile, anchor: anchor(e.currentTarget as Element) }))}
              onContextMenu={e => {
                e.preventDefault();
                if (tile.client) return;
                setMenu({
                  x: e.clientX,
                  y: e.clientY,
                  items: [{ key: 'remove', label: 'Remove from this list', icon: EyeOff, onSelect: () => void session.removeFromList(tile.id) }],
                });
              }}
            >
              <TileAvatar tile={tile} size={44} />
              {n > 0 && <span class="badge rail-badge">{n > 99 ? '99+' : n}</span>}
              {!tile.client && (
                <span class="rail-locked" aria-hidden="true">
                  <LockKeyhole size={12} />
                </span>
              )}
            </button>
          );
        })}
        <button type="button" class="rail-btn" title="Add Account" aria-label="Add Account" data-testid="rail-add-account" onClick={props.onAdd}>
          <Plus size={22} />
        </button>
      </div>
      <button type="button" class="rail-btn" title="Lock Session Web" aria-label="Lock Session Web" data-testid="rail-lock" onClick={() => lockEverything()}>
        <Lock size={20} />
      </button>
      {unlocking && <UnlockPopover tile={unlocking.tile} anchor={unlocking.anchor} onClose={() => setUnlocking(null)} />}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </nav>
  );
}

/** A locked account of the list, opened with its app password without leaving the app. */
function UnlockPopover(props: { tile: AccountTile; anchor: Anchor; onClose: () => void }) {
  const { tile } = props;
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Popover anchor={props.anchor} placement="right" onClose={() => !busy && props.onClose()} class="unlock-popover" role="dialog" label={`Unlock ${tile.name}`} testId="unlock-popover" focus="input">
      <div class="unlock-head">
        <ListedAvatar tile={tile} size={40} />
        <div class="grow">
          <strong class="break">{tile.name || 'Account'}</strong>
          <div class="muted small">Enter this account's app password</div>
        </div>
      </div>
      <form
        onSubmit={async e => {
          e.preventDefault();
          if (!pw || busy) return;
          setBusy(true);
          setError(null);
          await new Promise(r => setTimeout(r, 30));
          try {
            const opened = await session.open(pw);
            if (opened.sessionId !== tile.id) toast(`That password opened ${opened.account.displayName || 'another account'}`);
            props.onClose();
          } catch (err) {
            setError(err instanceof WrongPasswordError ? 'Incorrect password' : (err as Error).message);
            setBusy(false);
          }
        }}
      >
        <input
          class="input"
          type="password"
          autoComplete="current-password"
          placeholder="App password"
          value={pw}
          disabled={busy}
          onInput={e => setPw((e.target as HTMLInputElement).value)}
          data-testid="rail-unlock-password"
        />
        {error && <div class="error-text small">{error}</div>}
        <button class="btn primary" disabled={!pw || busy}>
          {busy ? (
            <>
              <Spinner small /> Unlocking…
            </>
          ) : (
            'Unlock'
          )}
        </button>
      </form>
      <button
        type="button"
        class="link-btn small muted"
        disabled={busy}
        onClick={() => {
          props.onClose();
          void session.removeFromList(tile.id);
        }}
      >
        Remove from this list
      </button>
    </Popover>
  );
}

type AddTab = 'signin' | 'create' | 'open';

/** Another account, on one screen: sign in with a recovery password, create one, or open one that is in this browser. */
export function AddAccountDialog(props: { client: SessionClient; onClose: () => void }) {
  useClient(props.client);
  const [tab, setTab] = useState<AddTab>('signin');
  const like = startLike(props.client);
  const tabs: Array<[AddTab, string]> = [
    ['signin', 'Sign in'],
    ['create', 'Create new'],
    ['open', 'In this browser'],
  ];
  return (
    <Modal title="Add Account" onClose={props.onClose} class="add-account">
      <p class="muted small">
        Each account has its own app password and stays open, receiving messages, until you lock Session Web. Your accounts are listed on the left.
      </p>
      <div class="segmented" role="tablist" aria-label="How to add the account">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} class={tab === id ? 'active' : ''} onClick={() => setTab(id)} data-testid={`add-account-${id}`}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'signin' && <SignInForm adding onSubmit={async v => void (await session.addNew({ ...v, restoring: true, settings: like }))} />}
      {tab === 'create' && <CreateAccountForm adding onSubmit={async v => void (await session.addNew({ ...v, restoring: false, settings: like }))} />}
      {tab === 'open' && <OpenAccountForm onSubmit={async pw => void (await session.open(pw))} />}
    </Modal>
  );
}
