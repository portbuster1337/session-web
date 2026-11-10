import { useMemo, useState } from 'preact/hooks';
import type { SessionClient } from '../client/client';
import type { ExpirationMode, Message } from '../client/types';
import { DEFAULT_DISAPPEAR_AFTER_READ, DEFAULT_DISAPPEAR_AFTER_SEND, DISAPPEAR_AFTER_READ_OPTIONS, DISAPPEAR_AFTER_SEND_OPTIONS, formatTimer } from '../client/types';
import { isSessionId } from '../core/keys';
import { prepareAvatar } from '../client/media';
import { Avatar, Confirm, Modal, QrCode, Spinner, Toggle, toast, passwordStrength } from './components';
import { useClient } from './hooks';
import {
  Ban,
  Bell,
  Camera,
  Copy,
  Crown,
  Eye,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Pencil,
  Pin,
  Route,
  Shield,
  ShieldCheck,
  Timer,
  Trash2,
  UserMinus,
  UserPlus,
  UserRound,
  Users,
} from './icons';
import { copyText, isGroup } from './util';
import { IdbBackend } from '../client/idb';
import { requestNotificationPermission } from './platform';

// ------------------------------------------------------------------------------------ new chat

export function NewConversationDialog(props: { client: SessionClient; onClose: () => void; onOpen: (id: string) => void }) {
  const { client } = props;
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const v = value.trim().toLowerCase();
  return (
    <Modal title="New message" onClose={props.onClose}>
      <form
        onSubmit={async e => {
          e.preventDefault();
          setError(null);
          setBusy(true);
          try {
            let id = v;
            if (!isSessionId(id)) {
              if (/^0[0-9a-f]/.test(id) && id.length > 50) throw new Error('That is not a valid Account ID');
              id = await client.resolveOns(v);
            }
            if (id === client.sessionId) {
              props.onOpen(id);
              return;
            }
            client.startConversation(id);
            props.onOpen(id);
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <p class="muted">Enter an Account ID (starts with 05) or an ONS name.</p>
        <textarea class="input mono" rows={3} placeholder="Account ID or ONS" value={value} onInput={e => setValue((e.target as HTMLTextAreaElement).value)} autoFocus data-testid="new-convo-input" />
        {error && <div class="error-text">{error}</div>}
        <div class="row-end">
          <button class="btn primary" disabled={!v || busy}>
            {busy ? <Spinner small /> : 'Next'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------------------------ groups

function MemberPicker(props: { client: SessionClient; selected: Set<string>; onToggle: (id: string) => void; exclude?: Set<string> }) {
  const { client } = props;
  const [q, setQ] = useState('');
  const contacts = client
    .conversationList()
    .filter(c => !isGroup(c.id) && c.id !== client.sessionId && !props.exclude?.has(c.id))
    .filter(c => !q || client.displayName(c.id).toLowerCase().includes(q.toLowerCase()) || c.id.includes(q.toLowerCase()));
  return (
    <div class="picker">
      <input class="input" placeholder="Search contacts" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
      <div class="picker-list">
        {contacts.length === 0 && <div class="muted small pad">No contacts. Paste Account IDs below.</div>}
        {contacts.map(c => (
          <label class="picker-row" key={c.id}>
            <input type="checkbox" checked={props.selected.has(c.id)} onChange={() => props.onToggle(c.id)} />
            <Avatar client={client} id={c.id} size={32} />
            <span class="grow">{client.displayName(c.id)}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function parseIds(text: string): Array<string> {
  return [...new Set((text.toLowerCase().match(/05[0-9a-f]{64}/g) ?? []))];
}

export function NewGroupDialog(props: { client: SessionClient; onClose: () => void; onCreated: (id: string) => void }) {
  const { client } = props;
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);
  const ids = [...new Set([...selected, ...parseIds(pasted)])].filter(x => x !== client.sessionId);
  return (
    <Modal title="Create group" onClose={props.onClose} wide>
      <input class="input" maxLength={100} placeholder="Group name" value={name} onInput={e => setName((e.target as HTMLInputElement).value)} autoFocus data-testid="group-name" />
      <MemberPicker
        client={client}
        selected={selected}
        onToggle={id => {
          const s = new Set(selected);
          if (s.has(id)) s.delete(id);
          else s.add(id);
          setSelected(s);
        }}
      />
      <textarea class="input mono small" rows={2} placeholder="Or paste Account IDs (one per line)" value={pasted} onInput={e => setPasted((e.target as HTMLTextAreaElement).value)} data-testid="group-members" />
      <p class="muted small">
        {ids.length} member{ids.length === 1 ? '' : 's'} selected · up to 100. You will be the group admin.
      </p>
      <div class="row-end">
        <button
          class="btn primary"
          disabled={!name.trim() || busy}
          onClick={async () => {
            setBusy(true);
            try {
              const id = await client.groups.createGroup(name, ids);
              props.onCreated(id);
            } catch (e) {
              toast((e as Error).message, 'error');
              setBusy(false);
            }
          }}
        >
          {busy ? <Spinner small /> : 'Create'}
        </button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------------------------ forward

export function ForwardDialog(props: { client: SessionClient; message: Message; onClose: () => void }) {
  const { client } = props;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const targets = client
    .conversationList()
    .filter(c => !(isGroup(c.id) && (client.groups.get(c.id)?.kicked || client.groups.get(c.id)?.destroyed)))
    .filter(c => !q || client.displayName(c.id).toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal title="Forward to" onClose={props.onClose}>
      <input class="input" placeholder="Search" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
      <div class="picker-list tall">
        {targets.map(c => (
          <label class="picker-row" key={c.id}>
            <input
              type="checkbox"
              checked={selected.has(c.id)}
              onChange={() => {
                const s = new Set(selected);
                if (s.has(c.id)) s.delete(c.id);
                else s.add(c.id);
                setSelected(s);
              }}
            />
            <Avatar client={client} id={c.id} size={32} name={client.displayName(c.id)} />
            <span class="grow">{client.displayName(c.id)}</span>
          </label>
        ))}
      </div>
      <p class="muted small">Media is re-encrypted before forwarding, so recipients cannot link it to the original message.</p>
      <div class="row-end">
        <button
          class="btn primary"
          disabled={!selected.size || busy}
          onClick={async () => {
            setBusy(true);
            try {
              await client.forward(props.message.id, [...selected]);
              toast(`Forwarded to ${selected.size} conversation${selected.size > 1 ? 's' : ''}`);
              props.onClose();
            } catch (e) {
              toast((e as Error).message, 'error');
              setBusy(false);
            }
          }}
        >
          {busy ? <Spinner small /> : `Forward${selected.size ? ` (${selected.size})` : ''}`}
        </button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------------------- disappearing

function DisappearingSettings(props: { client: SessionClient; convoId: string }) {
  const { client, convoId } = props;
  const convo = client.convos.get(convoId)!;
  const modes = client.expirationModes(convoId);
  const canChange = client.canChangeExpiration(convoId);
  const [mode, setMode] = useState<ExpirationMode>(convo.expirationMode);
  const [timer, setTimer] = useState<number>(convo.expirationSeconds || (convo.expirationMode === 'deleteAfterRead' ? DEFAULT_DISAPPEAR_AFTER_READ : DEFAULT_DISAPPEAR_AFTER_SEND));
  const [busy, setBusy] = useState(false);
  const options = mode === 'deleteAfterRead' ? DISAPPEAR_AFTER_READ_OPTIONS : DISAPPEAR_AFTER_SEND_OPTIONS;
  const changed = mode !== convo.expirationMode || (mode !== 'off' && timer !== convo.expirationSeconds);
  const labels: Record<ExpirationMode, { title: string; hint: string }> = {
    off: { title: 'Off', hint: 'Messages do not disappear' },
    deleteAfterRead: { title: 'Disappear after read', hint: 'Messages delete after they have been read' },
    deleteAfterSend: { title: 'Disappear after send', hint: 'Messages delete after they have been sent' },
  };
  return (
    <section class="settings-section">
      <h3 class="with-icon">
        <Timer size={18} /> Disappearing messages
      </h3>
      {!canChange && <p class="muted small">Only group admins can change this setting.</p>}
      {isGroup(convoId) && <p class="muted small">In groups, messages disappear after they are sent, for everyone.</p>}
      <div class="radio-list" role="radiogroup">
        {modes.map(m => (
          <label class={`radio-row ${!canChange ? 'disabled' : ''}`} key={m}>
            <input
              type="radio"
              name="exp-mode"
              checked={mode === m}
              disabled={!canChange}
              onChange={() => {
                setMode(m);
                if (m === 'deleteAfterRead' && !DISAPPEAR_AFTER_READ_OPTIONS.includes(timer)) setTimer(DEFAULT_DISAPPEAR_AFTER_READ);
                if (m === 'deleteAfterSend' && !DISAPPEAR_AFTER_SEND_OPTIONS.includes(timer)) setTimer(DEFAULT_DISAPPEAR_AFTER_SEND);
              }}
            />
            <span>
              <span>{labels[m].title}</span>
              <small class="muted">{labels[m].hint}</small>
            </span>
          </label>
        ))}
      </div>
      {mode !== 'off' && (
        <>
          <h4 class="muted small">Timer</h4>
          <div class="radio-list" role="radiogroup" data-testid="timer-options">
            {options.map(t => (
              <label class={`radio-row ${!canChange ? 'disabled' : ''}`} key={t}>
                <input type="radio" name="exp-timer" checked={timer === t} disabled={!canChange} onChange={() => setTimer(t)} />
                <span>{formatTimer(t)}</span>
              </label>
            ))}
          </div>
        </>
      )}
      {canChange && (
        <div class="row-end">
          <button
            class="btn primary"
            disabled={!changed || busy}
            data-testid="set-timer"
            onClick={async () => {
              setBusy(true);
              try {
                await client.setExpiration(convoId, mode, mode === 'off' ? 0 : timer);
                toast(mode === 'off' ? 'Disappearing messages turned off' : `Messages will disappear ${formatTimer(timer)} after ${mode === 'deleteAfterRead' ? 'being read' : 'being sent'}`);
              } catch (e) {
                toast((e as Error).message, 'error');
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? <Spinner small /> : 'Set'}
          </button>
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------------------- conversation settings

function memberRole(client: SessionClient, groupId: string, m: { sessionId: string; admin: boolean; inviteStatus: number; promotionStatus: number }) {
  if (m.admin) return { label: 'Admin', cls: 'admin' };
  if (m.promotionStatus > 0) return { label: 'Promotion pending', cls: 'pending' };
  if (m.inviteStatus === 1 || m.inviteStatus === 3) return { label: 'Invite pending', cls: 'pending' };
  if (m.inviteStatus === 2) return { label: 'Invite failed', cls: 'failed' };
  void client;
  void groupId;
  return { label: 'Member', cls: 'member' };
}

function GroupSettings(props: { client: SessionClient; groupId: string; onClosed: () => void }) {
  const { client, groupId } = props;
  const d = client.groups.describe(groupId)!;
  const members = [...client.groups.membersOf(groupId)].sort((a, b) => Number(b.admin) - Number(a.admin) || client.authorName(a.sessionId).localeCompare(client.authorName(b.sessionId)));
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(client.displayName(groupId));
  const [desc, setDesc] = useState(d.description ?? '');
  const [adding, setAdding] = useState(false);
  const [toAdd, setToAdd] = useState<Set<string>>(new Set());
  const [pasted, setPasted] = useState('');
  const [confirm, setConfirm] = useState<null | { kind: 'remove' | 'promote'; id: string } | 'leave' | 'destroy'>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast(ok);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <section class="settings-section">
        {editing ? (
          <div class="stack">
            <input class="input" value={name} maxLength={100} onInput={e => setName((e.target as HTMLInputElement).value)} />
            <textarea class="input" rows={2} maxLength={600} placeholder="Description" value={desc} onInput={e => setDesc((e.target as HTMLTextAreaElement).value)} />
            <div class="row-end">
              <button class="btn ghost" onClick={() => setEditing(false)}>
                Cancel
              </button>
              <button class="btn primary" disabled={busy || !name.trim()} onClick={() => void run(async () => (await client.groups.renameGroup(groupId, name, desc), setEditing(false)), 'Group updated')}>
                Save
              </button>
            </div>
          </div>
        ) : (
          <>
            {d.description && <p class="muted">{d.description}</p>}
            {d.admin && (
              <div class="row">
                <button class="btn ghost small with-icon" onClick={() => setEditing(true)}>
                  <Pencil size={16} /> Edit name & description
                </button>
                <label class="btn ghost small with-icon">
                  <Camera size={16} /> Group picture
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={e => {
                      const f = (e.target as HTMLInputElement).files?.[0];
                      if (f) void run(async () => {
                        const p = await prepareAvatar(f);
                        await client.groups.setGroupAvatar(groupId, p.data);
                      }, 'Group picture updated');
                    }}
                  />
                </label>
              </div>
            )}
          </>
        )}
      </section>
      <section class="settings-section">
        <h3 class="with-icon">
          <Users size={18} /> Members ({members.length})
        </h3>
        <p class="muted small">Session groups have two roles: admins (who can manage members and settings) and members.</p>
        <div class="member-list">
          {members.map(m => {
            const role = memberRole(client, groupId, m);
            const me = m.sessionId === client.sessionId;
            return (
              <div class="member-row" key={m.sessionId} data-testid="member-row">
                <Avatar client={client} id={m.sessionId} size={34} name={me ? client.account.displayName : m.name ?? client.authorName(m.sessionId)} />
                <span class="grow">
                  <span>{me ? 'You' : client.authorName(m.sessionId) || m.name}</span>
                  <span class={`role-badge ${role.cls}`}>
                    {m.admin && <Crown size={12} />} {role.label}
                  </span>
                </span>
                {d.admin && !me && (
                  <span class="row">
                    {!m.admin && (
                      <button class="icon-btn small" title="Promote to admin" aria-label="Promote to admin" onClick={() => setConfirm({ kind: 'promote', id: m.sessionId })}>
                        <Crown size={16} />
                      </button>
                    )}
                    <button class="icon-btn small danger" title="Remove from group" aria-label="Remove from group" onClick={() => setConfirm({ kind: 'remove', id: m.sessionId })}>
                      <UserMinus size={16} />
                    </button>
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {d.admin && !adding && (
          <button class="btn outline with-icon" onClick={() => setAdding(true)}>
            <UserPlus size={16} /> Add members
          </button>
        )}
        {adding && (
          <div class="stack">
            <MemberPicker
              client={client}
              selected={toAdd}
              exclude={new Set(members.map(m => m.sessionId))}
              onToggle={id => {
                const s = new Set(toAdd);
                if (s.has(id)) s.delete(id);
                else s.add(id);
                setToAdd(s);
              }}
            />
            <textarea class="input mono small" rows={2} placeholder="Or paste Account IDs" value={pasted} onInput={e => setPasted((e.target as HTMLTextAreaElement).value)} />
            <div class="row-end">
              <button class="btn ghost" onClick={() => setAdding(false)}>
                Cancel
              </button>
              <button
                class="btn primary"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await client.groups.addMembers(groupId, [...toAdd, ...parseIds(pasted)]);
                    setAdding(false);
                    setToAdd(new Set());
                    setPasted('');
                  }, 'Members invited')
                }
              >
                Invite
              </button>
            </div>
          </div>
        )}
      </section>
      <DisappearingSettings client={client} convoId={groupId} />
      <section class="settings-section">
        <button class="btn danger-outline with-icon" onClick={() => setConfirm('leave')}>
          <LogOut size={16} /> Leave group
        </button>
        {d.admin && (
          <button class="btn danger with-icon" onClick={() => setConfirm('destroy')}>
            <Trash2 size={16} /> Delete group for everyone
          </button>
        )}
      </section>
      {confirm === 'leave' && (
        <Confirm
          title="Leave group?"
          text="You will no longer receive messages from this group."
          confirm="Leave"
          danger
          onClose={() => setConfirm(null)}
          onConfirm={() => void run(async () => (await client.groups.leaveGroup(groupId), props.onClosed()))}
        />
      )}
      {confirm === 'destroy' && (
        <Confirm
          title="Delete group for everyone?"
          text="All members will see that the group was deleted. This cannot be undone."
          confirm="Delete"
          danger
          onClose={() => setConfirm(null)}
          onConfirm={() => void run(async () => (await client.groups.destroyGroup(groupId), props.onClosed()))}
        />
      )}
      {confirm && typeof confirm === 'object' && (
        <Confirm
          title={confirm.kind === 'remove' ? 'Remove member?' : 'Promote to admin?'}
          text={
            confirm.kind === 'remove'
              ? `${client.authorName(confirm.id)} will be removed and lose access to new messages.`
              : `${client.authorName(confirm.id)} will be able to manage members and group settings. This cannot be undone.`
          }
          confirm={confirm.kind === 'remove' ? 'Remove' : 'Promote'}
          danger={confirm.kind === 'remove'}
          onClose={() => setConfirm(null)}
          onConfirm={() =>
            void run(
              () => (confirm.kind === 'remove' ? client.groups.removeMembers(groupId, [confirm.id]) : client.groups.promote(groupId, confirm.id)),
              confirm.kind === 'remove' ? 'Member removed' : 'Promotion sent'
            )
          }
        />
      )}
    </>
  );
}

export function ConversationSettings(props: { client: SessionClient; convoId: string; onClose: () => void; onClosed: () => void }) {
  const { client, convoId } = props;
  useClient(client);
  const convo = client.convos.get(convoId);
  const [nick, setNick] = useState(convo?.nickname ?? '');
  const [confirm, setConfirm] = useState<null | 'delete' | 'block'>(null);
  if (!convo) return null;
  const group = isGroup(convoId);
  const nts = convoId === client.sessionId;
  return (
    <Modal title={group ? 'Group settings' : nts ? 'Note to Self' : 'Conversation settings'} onClose={props.onClose} wide class="side">
      <div class="profile-head">
        <Avatar client={client} id={convoId} size={72} name={client.displayName(convoId)} />
        <div class="name">{client.displayName(convoId)}</div>
        {!group && !nts && (
          <button class="mono small break link-btn with-icon" title="Copy Account ID" onClick={() => void copyText(convoId).then(() => toast('Account ID copied'))}>
            {convoId} <Copy size={14} />
          </button>
        )}
      </div>
      {group ? (
        <GroupSettings client={client} groupId={convoId} onClosed={props.onClosed} />
      ) : (
        <>
          {!nts && (
            <section class="settings-section">
              <h3 class="with-icon">
                <UserRound size={18} /> Nickname
              </h3>
              <p class="muted small">Only you see nicknames.</p>
              <div class="row">
                <input class="input grow" maxLength={100} placeholder={convo.name ?? 'Nickname'} value={nick} onInput={e => setNick((e.target as HTMLInputElement).value)} />
                <button class="btn outline" onClick={() => (client.setNickname(convoId, nick), toast('Nickname saved'))}>
                  Save
                </button>
              </div>
            </section>
          )}
          <DisappearingSettings client={client} convoId={convoId} />
          <section class="settings-section">
            <button class="btn ghost with-icon" onClick={() => client.setPinned(convoId, !(convo.priority > 0))}>
              <Pin size={16} /> {convo.priority > 0 ? 'Unpin conversation' : 'Pin conversation'}
            </button>
            {!nts && (
              <button class="btn ghost with-icon" onClick={() => (convo.blocked ? client.setBlocked(convoId, false) : setConfirm('block'))}>
                <Ban size={16} /> {convo.blocked ? 'Unblock' : 'Block'}
              </button>
            )}
            <button class="btn danger-outline with-icon" onClick={() => setConfirm('delete')}>
              <Trash2 size={16} /> {nts ? 'Clear messages' : 'Delete conversation'}
            </button>
          </section>
        </>
      )}
      {confirm === 'delete' && (
        <Confirm
          title={nts ? 'Clear all messages?' : 'Delete conversation?'}
          text="Messages are removed from this device."
          confirm="Delete"
          danger
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            client.deleteConversation(convoId);
            if (!nts) props.onClosed();
          }}
        />
      )}
      {confirm === 'block' && (
        <Confirm title="Block?" text="You will not receive messages from this account." confirm="Block" danger onClose={() => setConfirm(null)} onConfirm={() => client.setBlocked(convoId, true)} />
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------------------------ settings

type Tab = 'profile' | 'privacy' | 'notifications' | 'security' | 'network';

export function SettingsDialog(props: { client: SessionClient; onClose: () => void; onLock: () => void; onOpen: (id: string) => void }) {
  const { client } = props;
  useClient(client);
  const [tab, setTab] = useState<Tab>('profile');
  const tabs: Array<{ id: Tab; label: string; icon: preact.ComponentChild }> = [
    { id: 'profile', label: 'Profile', icon: <UserRound size={18} /> },
    { id: 'privacy', label: 'Privacy', icon: <Shield size={18} /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell size={18} /> },
    { id: 'security', label: 'Security', icon: <Lock size={18} /> },
    { id: 'network', label: 'Network', icon: <Globe size={18} /> },
  ];
  return (
    <Modal title="Settings" onClose={props.onClose} wide class="settings">
      <div class="settings-layout">
        <nav class="settings-nav">
          {tabs.map(t => (
            <button key={t.id} class={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
              {t.icon} {t.label}
            </button>
          ))}
          <button
            onClick={() => {
              props.onClose();
              props.onOpen(client.sessionId);
            }}
          >
            <Pencil size={18} /> Note to Self
          </button>
          <button class="lock" onClick={props.onLock}>
            <Lock size={18} /> Lock now
          </button>
        </nav>
        <div class="settings-content">
          {tab === 'profile' && <ProfileTab client={client} />}
          {tab === 'privacy' && <PrivacyTab client={client} />}
          {tab === 'notifications' && <NotificationsTab client={client} />}
          {tab === 'security' && <SecurityTab client={client} onLock={props.onLock} />}
          {tab === 'network' && <NetworkTab client={client} />}
        </div>
      </div>
    </Modal>
  );
}

function ProfileTab(props: { client: SessionClient }) {
  const { client } = props;
  const [name, setName] = useState(client.account.displayName);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState(false);
  return (
    <div>
      <div class="profile-head">
        <Avatar client={client} id={client.sessionId} size={96} name={client.account.displayName || 'You'} />
        <div class="row">
          <label class="btn ghost small with-icon">
            <Camera size={16} /> {busy ? 'Uploading…' : 'Change picture'}
            <input
              type="file"
              accept="image/*"
              hidden
              data-testid="avatar-input"
              onChange={async e => {
                const f = (e.target as HTMLInputElement).files?.[0];
                if (!f) return;
                setBusy(true);
                try {
                  const p = await prepareAvatar(f);
                  await client.setAvatar(p.data, p.contentType);
                  toast('Profile picture updated');
                } catch (err) {
                  toast((err as Error).message, 'error');
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
          {client.account.avatar && (
            <button class="btn ghost small with-icon" onClick={() => void client.removeAvatar()}>
              <Trash2 size={16} /> Remove
            </button>
          )}
        </div>
      </div>
      <section class="settings-section">
        <h3>Display name</h3>
        <div class="row">
          <input class="input grow" maxLength={100} value={name} onInput={e => setName((e.target as HTMLInputElement).value)} data-testid="display-name" />
          <button
            class="btn outline"
            disabled={!name.trim() || name.trim() === client.account.displayName}
            onClick={() => {
              try {
                client.setDisplayName(name);
                toast('Display name saved');
              } catch (e) {
                toast((e as Error).message, 'error');
              }
            }}
          >
            Save
          </button>
        </div>
        <p class="muted small">Your name and picture are shared with the people you message (they travel inside your encrypted messages).</p>
      </section>
      <section class="settings-section">
        <h3>Account ID</h3>
        <p class="mono break selectable" data-testid="account-id">
          {client.sessionId}
        </p>
        <div class="row">
          <button class="btn outline small with-icon" onClick={() => void copyText(client.sessionId).then(() => toast('Account ID copied'))}>
            <Copy size={16} /> Copy
          </button>
          <button class="btn ghost small" onClick={() => setQr(!qr)}>
            {qr ? 'Hide QR code' : 'Show QR code'}
          </button>
        </div>
        {qr && <QrCode value={client.sessionId} />}
      </section>
    </div>
  );
}

function PrivacyTab(props: { client: SessionClient }) {
  const { client } = props;
  const s = client.settings;
  return (
    <div>
      <section class="settings-section">
        <Toggle label="Read receipts" hint="Let people know when you've read their messages. Off by default." checked={s.readReceipts} onChange={v => client.updateSettings({ readReceipts: v })} />
        <Toggle label="Typing indicators" hint="Show and see when someone is typing in 1:1 chats. Off by default." checked={s.typingIndicators} onChange={v => client.updateSettings({ typingIndicators: v })} />
        <Toggle
          label="Download media from contacts automatically"
          hint="Media from message requests is never downloaded until you accept."
          checked={s.autoDownloadFromContacts}
          onChange={v => client.updateSettings({ autoDownloadFromContacts: v })}
        />
        <Toggle
          label="Remove metadata from photos and videos"
          hint="Strips EXIF (camera, GPS location) from photos and location/metadata boxes from MP4/MOV videos before sending."
          checked={s.stripMetadata}
          onChange={v => client.updateSettings({ stripMetadata: v })}
        />
      </section>
      <section class="settings-section">
        <h3 class="with-icon">
          <ShieldCheck size={18} /> How Session Web protects you
        </h3>
        <ul class="feature-list small">
          <li>Messages, files and profile pictures are end-to-end encrypted in this browser (Session protocol, same as the official apps).</li>
          <li>All network requests are onion-routed through 3 service nodes. The local relay only forwards encrypted blobs.</li>
          <li>Everything stored in this browser is encrypted with a key derived from your app password (Argon2id + XChaCha20-Poly1305). Stored record names are keyed hashes.</li>
          <li>No analytics, no third-party resources, no link previews; links only open after you confirm.</li>
        </ul>
      </section>
    </div>
  );
}

function NotificationsTab(props: { client: SessionClient }) {
  const { client } = props;
  const s = client.settings;
  const supported = 'Notification' in window;
  return (
    <section class="settings-section">
      <Toggle
        label="Desktop notifications"
        hint={supported ? 'Shown while this tab is open in the background.' : 'Not supported by this browser.'}
        checked={s.notifications}
        disabled={!supported}
        onChange={async v => {
          if (v && !(await requestNotificationPermission())) {
            toast('Notification permission was denied', 'error');
            return;
          }
          client.updateSettings({ notifications: v });
        }}
      />
      <h4 class="muted small">Notification content</h4>
      <div class="radio-list">
        {(
          [
            ['none', 'No name or content'],
            ['name', 'Name only'],
            ['message', 'Name and message'],
          ] as const
        ).map(([v, l]) => (
          <label class="radio-row" key={v}>
            <input type="radio" name="notif" checked={s.notificationContent === v} onChange={() => client.updateSettings({ notificationContent: v })} />
            <span>{l}</span>
          </label>
        ))}
      </div>
    </section>
  );
}

function SecurityTab(props: { client: SessionClient; onLock: () => void }) {
  const { client } = props;
  const [reveal, setReveal] = useState<string | null>(null);
  const [askPw, setAskPw] = useState<null | 'reveal' | 'change'>(null);
  const [pw, setPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const blocked = client.blockedList();
  const strength = passwordStrength(newPw);
  return (
    <div>
      <section class="settings-section">
        <h3 class="with-icon">
          <KeyRound size={18} /> Recovery password
        </h3>
        <p class="muted small">Use it to sign in on another device. Never share it.</p>
        {reveal ? (
          <>
            <p class="mono recovery break selectable" data-testid="recovery-reveal">
              {reveal}
            </p>
            <div class="row">
              <button class="btn outline small with-icon" onClick={() => void copyText(reveal).then(() => toast('Copied'))}>
                <Copy size={16} /> Copy
              </button>
              <button class="btn ghost small" onClick={() => setReveal(null)}>
                Hide
              </button>
            </div>
          </>
        ) : (
          <button class="btn outline with-icon" onClick={() => setAskPw('reveal')}>
            <Eye size={16} /> Show recovery password
          </button>
        )}
      </section>
      <section class="settings-section">
        <h3 class="with-icon">
          <Lock size={18} /> App password & lock
        </h3>
        <button class="btn outline" onClick={() => setAskPw('change')}>
          Change app password
        </button>
        <label class="field">
          <span>Lock automatically after inactivity</span>
          <select class="input" value={String(client.settings.autoLockMinutes)} onChange={e => client.updateSettings({ autoLockMinutes: Number((e.target as HTMLSelectElement).value) })}>
            {[0, 5, 15, 30, 60, 240].map(m => (
              <option key={m} value={String(m)}>
                {m === 0 ? 'Never' : m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? 's' : ''}`}
              </option>
            ))}
          </select>
        </label>
        <button class="btn ghost with-icon" onClick={props.onLock}>
          <Lock size={16} /> Lock now
        </button>
      </section>
      <section class="settings-section">
        <h3 class="with-icon">
          <Ban size={18} /> Blocked contacts
        </h3>
        {blocked.length === 0 && <p class="muted small">Nobody is blocked.</p>}
        {blocked.map(c => (
          <div class="member-row" key={c.id}>
            <Avatar client={client} id={c.id} size={30} />
            <span class="grow">{client.displayName(c.id)}</span>
            <button class="btn ghost small" onClick={() => client.setBlocked(c.id, false)}>
              Unblock
            </button>
          </div>
        ))}
      </section>
      <section class="settings-section">
        <h3 class="danger-text">Remove account from this browser</h3>
        <p class="muted small">Deletes all encrypted data stored by Session Web here. Your account keeps working on your other devices.</p>
        <button class="btn danger with-icon" onClick={() => setConfirmWipe(true)}>
          <Trash2 size={16} /> Remove from this browser
        </button>
      </section>
      {askPw && (
        <Modal title={askPw === 'reveal' ? 'Enter your app password' : 'Change app password'} onClose={() => (setAskPw(null), setPw(''), setNewPw(''), setNewPw2(''))}>
          <form
            onSubmit={async e => {
              e.preventDefault();
              setBusy(true);
              try {
                if (askPw === 'reveal') {
                  if (!(await client.checkPassword(pw))) throw new Error('Incorrect password');
                  setReveal(client.recoveryPassword());
                } else {
                  if (newPw.length < 8) throw new Error('The new password must have at least 8 characters');
                  if (newPw !== newPw2) throw new Error('Passwords do not match');
                  await client.changePassword(pw, newPw);
                  toast('App password changed');
                }
                setAskPw(null);
                setPw('');
                setNewPw('');
                setNewPw2('');
              } catch (err) {
                toast((err as Error).message, 'error');
              } finally {
                setBusy(false);
              }
            }}
          >
            <input class="input" type="password" autoComplete="current-password" placeholder="Current app password" value={pw} onInput={e => setPw((e.target as HTMLInputElement).value)} autoFocus />
            {askPw === 'change' && (
              <>
                <input class="input" type="password" autoComplete="new-password" placeholder="New app password" value={newPw} onInput={e => setNewPw((e.target as HTMLInputElement).value)} />
                <div class="strength">
                  <div class={`bar s${strength.score}`} />
                  {newPw && <span class="muted small">{strength.label}</span>}
                </div>
                <input class="input" type="password" autoComplete="new-password" placeholder="Confirm new password" value={newPw2} onInput={e => setNewPw2((e.target as HTMLInputElement).value)} />
              </>
            )}
            <div class="row-end">
              <button class="btn primary" disabled={!pw || busy}>
                {busy ? <Spinner small /> : 'Continue'}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {confirmWipe && (
        <Confirm
          title="Remove from this browser?"
          text="All local data (keys, messages, media) is deleted. Make sure you have your recovery password."
          confirm="Remove"
          danger
          onClose={() => setConfirmWipe(false)}
          onConfirm={async () => {
            await client.lock();
            await new IdbBackend().destroy();
            location.reload();
          }}
        />
      )}
    </div>
  );
}

function NetworkTab(props: { client: SessionClient }) {
  const { client } = props;
  const paths = client.net.getPathsForDisplay();
  const labels = ['Guard', 'Relay', 'Exit'];
  const stats = useMemo(() => client.net.stats, [client.version]);
  return (
    <div>
      <section class="settings-section">
        <h3 class="with-icon">
          <Route size={18} /> Onion paths
        </h3>
        <p class="muted small">Requests leave your browser through the local relay to a guard node, then hop through two more service nodes before reaching their destination. Each hop only knows the previous and next hop.</p>
        <p>
          Status: <strong class={`net-${client.netStatus}`}>{client.netStatus}</strong>
          {client.lastError && client.netStatus !== 'online' ? ` (${client.lastError})` : ''}
        </p>
        {paths.length === 0 && <p class="muted">No paths built yet.</p>}
        {paths.map((p, i) => (
          <div class="path" key={i}>
            <div class="path-node you">This browser</div>
            {p.map((n, j) => (
              <div class="path-node" key={n.ed25519}>
                <span class="muted small">{labels[j] ?? 'Hop'}</span> {n.ip}
              </div>
            ))}
          </div>
        ))}
        <p class="muted small">
          Service nodes known: {client.net.poolSize} · onion requests sent: {stats.onionRequests} · failures: {stats.failures}
        </p>
      </section>
    </div>
  );
}
