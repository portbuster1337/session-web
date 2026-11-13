import { useEffect, useMemo, useState } from 'preact/hooks';
import type { ComponentChild } from 'preact';
import type { SessionClient } from '../client/client';
import type { ExpirationMode, Message, NotifySetting } from '../client/types';
import { DEFAULT_DISAPPEAR_AFTER_READ, DEFAULT_DISAPPEAR_AFTER_SEND, DISAPPEAR_AFTER_READ_OPTIONS, DISAPPEAR_AFTER_SEND_OPTIONS, formatTimer } from '../client/types';
import type { GroupMember } from '../core/groups';
import { isSessionId } from '../core/keys';
import { prepareAvatar } from '../client/media';
import { Avatar, Confirm, Modal, QrCode, Spinner, Toggle, confirmDialog, showDialog, toast, passwordStrength } from './components';
import { useCachedUrl, useClient } from './hooks';
import { communityErrorText, conversationActions, showBanDialog, showNicknameDialog, showUnblockDialog } from './actions';
import { isBlindedId, isCommunityId } from '../core/sogs';
import type { DefaultRoom } from '../client/communities';
import { sniffMime } from '../client/media';
import { t, tStripped } from './strings';
import {
  Bell,
  ShieldMinus,
  ShieldPlus,
  UserRoundCheck,
  Camera,
  Copy,
  Crown,
  Eye,
  Globe,
  KeyRound,
  Lock,
  MessageSquareWarning,
  Palette,
  Pencil,
  Route,
  Shield,
  ShieldCheck,
  StickyNote,
  MessageSquare,
  Timer,
  Trash2,
  UserMinus,
  UserPlus,
  UserRound,
  UserRoundPen,
  UserRoundX,
  Users,
} from './icons';
import { copyText, isGroup } from './util';
import { requestNotificationPermission } from './platform';
import { AppearanceTab } from './appearance';
import { RelaySettings } from './relays';
import { ViewableAvatar } from './viewer';
import { session } from './session';
import { DuressSection } from './security';

// ------------------------------------------------------------------------------------ new chat

/** session-desktop ONSResolve.onsNameRegex */
const ONS_NAME = /^\w([\w-]*\w)?$/;

/** session-desktop OverlayMessage: an Account ID or an ONS name */
export function NewConversationDialog(props: { client: SessionClient; onClose: () => void; onOpen: (id: string) => void }) {
  const { client } = props;
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = (id: string) => {
    client.startConversation(id);
    props.onOpen(id);
  };
  const submit = async () => {
    setError(null);
    const v = value.trim().toLowerCase();
    if (!v) return setError(tStripped('accountIdErrorInvalid'));
    if (isSessionId(v)) return open(v);
    // blinded and group ids cannot be messaged directly
    if (/^(03|05|15|25)[0-9a-f]{64}$/.test(v)) return setError(tStripped('accountIdErrorInvalid'));
    if (!ONS_NAME.test(v)) return setError(tStripped('onsErrorNotRecognized'));
    setBusy(true);
    try {
      open(await client.resolveOns(v));
    } catch (e) {
      const msg = (e as Error).message;
      setError(tStripped(/not found|Invalid ONS/i.test(msg) ? 'onsErrorNotRecognized' : 'onsErrorUnableToSearch'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="New Message" onClose={props.onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          void submit();
        }}
      >
        <p class="muted">{t('messageNewDescriptionDesktop')}</p>
        <textarea
          class="input mono"
          rows={3}
          placeholder={tStripped('accountIdOrOnsEnter')}
          value={value}
          onInput={e => {
            setValue((e.target as HTMLTextAreaElement).value);
            setError(null);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          autoFocus
          spellcheck={false}
          data-testid="new-convo-input"
        />
        {error && (
          <div class="error-text" data-testid="new-convo-error">
            {error}
          </div>
        )}
        <div class="row-end">
          <button class="btn primary" disabled={!value.trim() || busy}>
            {busy ? <Spinner small /> : 'Next'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------------------- communities

/** session-desktop OverlayCommunity: a community's URL, or one of Session's own communities */
export function JoinCommunityDialog(props: { client: SessionClient; onClose: () => void; onOpen: (id: string) => void }) {
  const { client } = props;
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rooms, setRooms] = useState<Array<DefaultRoom> | null | 'failed'>(null);
  useEffect(() => {
    let alive = true;
    void client.communities
      .defaultRooms()
      .then(r => alive && setRooms(r))
      .catch(() => alive && setRooms('failed'));
    return () => {
      alive = false;
    };
  }, []);
  const join = async (url: string, key: string) => {
    setError(null);
    setBusy(key);
    try {
      const id = await client.communities.join(url);
      toast(tStripped('communityJoined'));
      props.onOpen(id);
    } catch (e) {
      setError(communityErrorText(e));
      setBusy(null);
    }
  };
  return (
    <Modal title={tStripped('communityJoin')} onClose={props.onClose}>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (value.trim() && !busy) void join(value.trim(), 'url');
        }}
      >
        <textarea
          class="input mono"
          rows={3}
          placeholder={tStripped('communityEnterUrl')}
          value={value}
          onInput={e => {
            setValue((e.target as HTMLTextAreaElement).value);
            setError(null);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (value.trim() && !busy) void join(value.trim(), 'url');
            }
          }}
          autoFocus
          spellcheck={false}
          data-testid="join-community-input"
        />
        {error && (
          <div class="error-text" data-testid="join-community-error">
            {error}
          </div>
        )}
        <div class="row-end">
          <button class="btn primary" disabled={!value.trim() || !!busy} data-testid="join-community-button">
            {busy === 'url' ? <Spinner small /> : tStripped('join')}
          </button>
        </div>
      </form>
      <h3 class="muted small section-title">{tStripped('communityJoinOfficial')}</h3>
      <div class="room-list" data-testid="default-communities">
        {rooms === null && <Spinner small />}
        {rooms === 'failed' && <p class="muted small">{tStripped('communityErrorDescription')}</p>}
        {Array.isArray(rooms) &&
          rooms.map(r => (
            <button key={r.token} class="room-row" disabled={!!busy} onClick={() => void join(r.url, r.token)} data-testid={`default-community-${r.token}`}>
              <RoomImage client={client} room={r} />
              <span class="grow">
                <span class="room-name">{r.name}</span>
                {r.activeUsers !== undefined && <span class="muted small block">{tStripped(r.activeUsers === 1 ? 'membersActiveOne' : 'membersActiveOther', { count: r.activeUsers })}</span>}
              </span>
              {busy === r.token && <Spinner small />}
            </button>
          ))}
      </div>
    </Modal>
  );
}

function RoomImage(props: { client: SessionClient; room: DefaultRoom }) {
  const { client, room } = props;
  const [type, setType] = useState('image/webp');
  const url = useCachedUrl(
    room.imageId !== undefined ? `room-image:${room.token}:${room.imageId}` : null,
    async () => {
      const data = await client.communities.defaultRoomImage(room.token, room.imageId!);
      if (data) setType(sniffMime(data, 'image/webp'));
      return data;
    },
    type
  );
  return (
    <span class="avatar" style={{ width: '40px', height: '40px', fontSize: '16px' }} aria-hidden="true">
      {url ? <img src={url} alt="" draggable={false} /> : <span class="avatar-fallback">{room.name.slice(0, 1).toUpperCase()}</span>}
    </span>
  );
}

/** session-desktop InviteContactsDialog for a community: an invitation to each one picked */
export function InviteToCommunityDialog(props: { client: SessionClient; convoId: string; onClose: () => void }) {
  const { client, convoId } = props;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={tStripped('membersInvite')} onClose={props.onClose}>
      <MemberPicker
        client={client}
        selected={selected}
        onToggle={id => {
          const s2 = new Set(selected);
          if (s2.has(id)) s2.delete(id);
          else s2.add(id);
          setSelected(s2);
        }}
      />
      <div class="row-end">
        <button
          class="btn primary"
          disabled={!selected.size || busy}
          data-testid="invite-contacts-button"
          onClick={async () => {
            setBusy(true);
            try {
              await client.inviteToCommunity(convoId, [...selected]);
              toast(tStripped('groupInviteSent'));
              props.onClose();
            } catch (e) {
              toast((e as Error).message, 'error');
              setBusy(false);
            }
          }}
        >
          {busy ? <Spinner small /> : tStripped('membersInviteTitle')}
        </button>
      </div>
    </Modal>
  );
}

/** names for "… was promoted to Admin." and the like (session-desktop getPromotedGroupUpdateChangeStr) */
function namesArgs(client: SessionClient, ids: Array<string>) {
  const names = ids.map(x => client.authorName(x));
  return { name: names[0] ?? '', other_name: names[1] ?? '', count: Math.max(0, names.length - 1) };
}

/** session-desktop AddModeratorsDialog: Account IDs (or blinded IDs), separated by commas, up to 20 */
export function AddAdminsDialog(props: { client: SessionClient; convoId: string; onClose: () => void }) {
  const { client, convoId } = props;
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const ids = value
    .split(',')
    .map(x => x.trim().toLowerCase())
    .filter(Boolean);
  const add = async () => {
    if (!ids.length || ids.some(x => !/^(05|15|25)[0-9a-f]{64}$/.test(x))) {
      toast(tStripped('accountIdErrorInvalid'), 'error');
      return;
    }
    setBusy(true);
    try {
      await client.communities.setAdmins(convoId, ids, true);
      const a = namesArgs(client, ids);
      toast(tStripped(ids.length === 1 ? 'adminPromotedToAdmin' : ids.length === 2 ? 'adminTwoPromotedToAdmin' : 'adminMorePromotedToAdmin', a));
      setValue('');
      props.onClose();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={tStripped('addAdminOther')} onClose={props.onClose}>
      <p class="muted confirm-text">{t('addAdminsDescription')}</p>
      <input
        class="input mono"
        placeholder={tStripped('accountId')}
        value={value}
        disabled={busy}
        onInput={e => setValue((e.target as HTMLInputElement).value)}
        onKeyDown={e => e.key === 'Enter' && void add()}
        autoFocus
        data-testid="add-admins-input"
      />
      <div class="row-end">
        <button class="btn ghost" onClick={props.onClose}>
          Cancel
        </button>
        <button class="btn primary" disabled={busy || !value.trim() || ids.length > 20} onClick={() => void add()} data-testid="add-admins-confirm-button">
          {busy ? <Spinner small /> : tStripped('add')}
        </button>
      </div>
    </Modal>
  );
}

/** session-desktop RemoveModeratorsDialog: the room's admins and moderators, to pick from */
export function RemoveAdminsDialog(props: { client: SessionClient; convoId: string; onClose: () => void }) {
  const { client, convoId } = props;
  useClient(client);
  const r = client.communities.get(convoId);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const me = r ? client.communities.ourId(r) : '';
  const mods = r ? [...new Set([...r.admins, ...r.moderators])].filter(x => x !== me) : [];
  return (
    <Modal title={tStripped('adminRemove')} onClose={props.onClose}>
      {mods.length ? (
        <div class="picker-list">
          {mods.map(id => (
            <label class="picker-row" key={id}>
              <input
                type="checkbox"
                checked={picked.has(id)}
                onChange={() => {
                  const n = new Set(picked);
                  if (n.has(id)) n.delete(id);
                  else n.add(id);
                  setPicked(n);
                }}
              />
              <Avatar client={client} id={id} size={32} name={client.authorName(id)} />
              <span class="grow">
                {client.authorName(id)}
                <span class="block muted small mono">{`${id.slice(0, 10)}…`}</span>
              </span>
            </label>
          ))}
        </div>
      ) : (
        <p class="muted">{tStripped('adminRemoveCommunityNone')}</p>
      )}
      <div class="row-end">
        <button class="btn ghost" onClick={props.onClose} disabled={busy}>
          Cancel
        </button>
        <button
          class="btn danger"
          disabled={busy || !picked.size}
          data-testid="remove-admins-confirm-button"
          onClick={async () => {
            setBusy(true);
            const ids = [...picked];
            try {
              await client.communities.setAdmins(convoId, ids, false);
              toast(tStripped(ids.length === 1 ? 'adminRemovedUser' : ids.length === 2 ? 'adminRemovedUserOther' : 'adminRemovedUserMultiple', namesArgs(client, ids)));
              props.onClose();
            } catch (e) {
              toast((e as Error).message, 'error');
              setBusy(false);
            }
          }}
        >
          {busy ? <Spinner small /> : tStripped('remove')}
        </button>
      </div>
    </Modal>
  );
}

/** session-desktop UpdateConversationDetailsDialog (community) and its picture (EditProfilePictureModal) */
export function EditCommunityDialog(props: { client: SessionClient; convoId: string; onClose: () => void }) {
  const { client, convoId } = props;
  const r = client.communities.get(convoId);
  const [name, setName] = useState(r?.name ?? '');
  const [description, setDescription] = useState(r?.description ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!r) return null;
  const nameBytes = new TextEncoder().encode(name.trim()).length;
  const descBytes = new TextEncoder().encode(description.trim()).length;
  const nameError = !name.trim() ? tStripped('communityNameEnterPlease') : nameBytes > 100 ? tStripped('updateCommunityInformationEnterShorterName') : null;
  const descError = descBytes > 600 ? tStripped('updateCommunityInformationEnterShorterDescription') : null;
  return (
    <Modal title={tStripped('updateCommunityInformation')} onClose={props.onClose}>
      <div class="profile-head">
        <ViewableAvatar client={client} id={convoId} size={72} name={r.name} />
        <label class="btn ghost small with-icon file-btn">
          <Camera size={16} /> Change picture
          <input
            type="file"
            accept="image/*"
            hidden
            data-testid="community-image-input"
            onChange={async e => {
              const input = e.target as HTMLInputElement;
              const f = input.files?.[0];
              input.value = '';
              if (!f) return;
              setBusy(true);
              try {
                const p = await prepareAvatar(f);
                await client.communities.setRoomImage(convoId, p.data);
                toast('Picture updated');
              } catch (err) {
                toast((err as Error).message, 'error');
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
      </div>
      <p class="muted small">{tStripped('updateCommunityInformationDescription')}</p>
      <input class="input" placeholder={tStripped('communityNameEnter')} value={name} onInput={e => setName((e.target as HTMLInputElement).value)} data-testid="community-name-input" />
      {nameError && name !== r.name && <div class="error-text small">{nameError}</div>}
      <textarea
        class="input"
        rows={4}
        placeholder={tStripped('communityDescriptionEnter')}
        value={description}
        onInput={e => setDescription((e.target as HTMLTextAreaElement).value)}
        data-testid="community-description-input"
      />
      {descError && <div class="error-text small">{descError}</div>}
      {error && <div class="error-text small">{error}</div>}
      <div class="row-end">
        <button class="btn ghost" onClick={props.onClose} disabled={busy}>
          Cancel
        </button>
        <button
          class="btn primary"
          disabled={busy || !!nameError || !!descError || (name.trim() === r.name && description.trim() === (r.description ?? ''))}
          data-testid="community-update-button"
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await client.communities.updateRoom(convoId, { name: name.trim() !== r.name ? name : undefined, description: description.trim() !== (r.description ?? '') ? description : undefined });
              props.onClose();
            } catch (e) {
              setError((e as Error).message);
              setBusy(false);
            }
          }}
        >
          {busy ? <Spinner small /> : tStripped('save')}
        </button>
      </div>
    </Modal>
  );
}

/**
 * session-desktop UserProfileModal of a community member: their name and picture, their blinded
 * ID (or Account ID, once known), and "Message" (unless they take no message requests).
 */
export function MemberProfileDialog(props: { client: SessionClient; roomId: string; id: string; onClose: () => void; onOpen: (convoId: string) => void }) {
  const { client, roomId, id } = props;
  useClient(client);
  const known = client.communities.resolveBlinded(id);
  const shown = known ?? id;
  const name = known ? client.displayName(known) : client.authorName(id);
  const blocked = !known && !client.communities.takesRequests(id);
  const me = client.isMe(id);
  return (
    <Modal title="" onClose={props.onClose} class="member-profile">
      <div class="profile-head">
        <ViewableAvatar client={client} id={id} size={96} name={name} />
        <div class="name" data-testid="member-profile-name">
          {name}
        </div>
        <span class="pill small">{known ? tStripped('accountId') : tStripped('blindedId')}</span>
        <div class="mono small break selectable center-text" data-testid="member-profile-id">
          {shown}
        </div>
        {!known && <p class="muted small center-text">{tStripped('tooltipBlindedIdCommunities')}</p>}
        {blocked && (
          <p class="muted small center-text" data-testid="message-requests-turned-off">
            {t('messageRequestsTurnedOff', { name })}
          </p>
        )}
      </div>
      {!me && (
        <div class="row-center">
          <button
            class="btn primary with-icon"
            disabled={blocked}
            data-testid="new-session-conversation"
            onClick={() => {
              try {
                props.onOpen(client.startBlindedConversation(roomId, id));
              } catch (e) {
                toast((e as Error).message, 'error');
              }
            }}
          >
            <MessageSquare size={16} /> {tStripped('message')}
          </button>
          {known && (
            <button class="btn ghost with-icon" onClick={() => void copyText(known).then(() => toast(tStripped('copied')))}>
              <Copy size={16} /> Copy
            </button>
          )}
        </div>
      )}
    </Modal>
  );
}

/** a community's details in its settings: members, description, its URL, our blinded ID there */
function CommunitySettings(props: { client: SessionClient; convoId: string }) {
  const { client, convoId } = props;
  const r = client.communities.get(convoId);
  const url = client.communities.url(convoId);
  if (!r || !url) return null;
  const me = client.communities.ourId(r);
  const role = client.communities.role(convoId, me);
  return (
    <section class="settings-section" data-testid="community-settings">
      {r.activeUsers !== undefined && <p class="muted small center-text">{tStripped(r.activeUsers === 1 ? 'membersActiveOne' : 'membersActiveOther', { count: r.activeUsers })}</p>}
      {r.description && <p class="community-description selectable">{r.description}</p>}
      <h3 class="small">{tStripped('communityUrl')}</h3>
      <button class="mono small break link-btn with-icon" title={tStripped('communityUrlCopy')} onClick={() => void copyText(url).then(() => toast(tStripped('copied')))} data-testid="community-url">
        {url} <Copy size={14} />
      </button>
      <h3 class="small">Your Blinded ID{role ? ` (${tStripped(role === 'admin' ? 'admin' : 'moderator')})` : ''}</h3>
      <p class="muted small">{tStripped('communityModOtherBlindedId')}</p>
      <button class="mono small break link-btn with-icon" title="Copy" onClick={() => void copyText(me).then(() => toast(tStripped('copied')))}>
        {me} <Copy size={14} />
      </button>
      {!r.write && <p class="muted small">{tStripped('permissionsWriteCommunity')}</p>}
      <CommunityAdminSettings client={client} convoId={convoId} />
    </section>
  );
}

/** session-desktop CommunityAdminActions ("Admin Settings"): bans for moderators; admins also promote and demote */
function CommunityAdminSettings(props: { client: SessionClient; convoId: string }) {
  const { client, convoId } = props;
  if (!client.communities.isModerator(convoId)) return null;
  const admin = client.communities.isAdmin(convoId);
  return (
    <div class="admin-settings" data-testid="community-admin-settings">
      <h3 class="small">{tStripped('adminSettings')}</h3>
      <div class="actions-section">
        <button class="btn ghost with-icon" onClick={() => showBanDialog(client, convoId, 'ban')} data-testid="ban-user-menu-option">
          <UserRoundX size={16} /> {tStripped('banUser')}
        </button>
        <button class="btn ghost with-icon" onClick={() => showBanDialog(client, convoId, 'unban')} data-testid="unban-user-menu-option">
          <UserRoundCheck size={16} /> {tStripped('banUnbanUser')}
        </button>
        {admin && (
          <>
            <button class="btn ghost with-icon" onClick={() => showDialog(close => <AddAdminsDialog client={client} convoId={convoId} onClose={close} />)} data-testid="add-admins-menu-option">
              <ShieldPlus size={16} /> {tStripped('addAdminOther')}
            </button>
            <button class="btn ghost with-icon" onClick={() => showDialog(close => <RemoveAdminsDialog client={client} convoId={convoId} onClose={close} />)} data-testid="remove-admins-menu-option">
              <ShieldMinus size={16} /> {tStripped('adminRemove')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** session-desktop NotificationForConversationModal: All Messages, Mentions Only, Mute */
function NotificationSettings(props: { client: SessionClient; convoId: string }) {
  const { client, convoId } = props;
  if (!client.canSetNotify(convoId)) return null;
  const current = client.notifySetting(convoId);
  const options: Array<[NotifySetting, string]> = [
    ['all', tStripped('notificationsAllMessages')],
    ['mentions_only', tStripped('notificationsMentionsOnly')],
    ['disabled', tStripped('notificationsMute')],
  ];
  return (
    <section class="settings-section" data-testid="notification-settings">
      <h3 class="with-icon">
        <Bell size={18} /> {tStripped('sessionNotifications')}
      </h3>
      <div class="radio-list" role="radiogroup">
        {options.map(([value, label]) => (
          <label class="radio-row" key={value}>
            <input type="radio" name="notify" checked={current === value} onChange={() => client.setNotify(convoId, value)} data-testid={`notifications-${value}`} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------------------------ groups

function MemberPicker(props: { client: SessionClient; selected: Set<string>; onToggle: (id: string) => void; exclude?: Set<string> }) {
  const { client } = props;
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const all = client.contactList().filter(c => !props.exclude?.has(c.id));
  const contacts = all.filter(c => !query || client.displayName(c.id).toLowerCase().includes(query) || c.id.includes(query));
  return (
    <div class="picker">
      <input class="input" placeholder="Search Contacts" value={q} onInput={e => setQ((e.target as HTMLInputElement).value)} />
      <div class="picker-list">
        {all.length === 0 && <div class="muted small pad">{t('contactNone')}. You can paste Account IDs below.</div>}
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
  return [...new Set(text.toLowerCase().match(/05[0-9a-f]{64}/g) ?? [])];
}

export function NewGroupDialog(props: { client: SessionClient; onClose: () => void; onCreated: (id: string) => void }) {
  const { client } = props;
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = [...new Set([...selected, ...parseIds(pasted)])].filter(x => x !== client.sessionId);
  return (
    <Modal title="Create Group" onClose={props.onClose} wide>
      <input
        class="input"
        maxLength={100}
        placeholder={tStripped('groupNameEnter')}
        value={name}
        onInput={e => {
          setName((e.target as HTMLInputElement).value);
          setError(null);
        }}
        autoFocus
        data-testid="group-name"
      />
      {error && <div class="error-text">{error}</div>}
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
          disabled={busy}
          onClick={async () => {
            if (!name.trim()) {
              setError(tStripped('groupNameEnterPlease'));
              return;
            }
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
  const hasFiles = props.message.attachments.length > 0;
  const targets = client
    .conversationList()
    .filter(c => !(isGroup(c.id) && (client.groups.get(c.id)?.kicked || client.groups.get(c.id)?.destroyed)))
    // (read-only communities)
    .filter(c => client.canWrite(c.id))
    // media cannot be sent to someone who has not accepted our message request yet
    .filter(c => !hasFiles || client.canSendAttachments(c.id))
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

/** session-desktop DisappearingMessagesPage / DisappearingModes / TimeOptions */
function DisappearingSettings(props: { client: SessionClient; convoId: string }) {
  const { client, convoId } = props;
  const convo = client.convos.get(convoId)!;
  const group = isGroup(convoId);
  const modes = client.expirationModes(convoId);
  // Note to Self and groups only have "disappear after send": then only the timer (with "Off") is shown
  const singleMode = modes.length === 2 ? modes[1] : null;
  const canChange = client.canChangeExpiration(convoId);
  const [mode, setMode] = useState<ExpirationMode>(convo.expirationMode);
  const [timer, setTimer] = useState<number>(
    singleMode
      ? convo.expirationMode === 'off'
        ? 0
        : convo.expirationSeconds
      : convo.expirationSeconds || (convo.expirationMode === 'deleteAfterRead' ? DEFAULT_DISAPPEAR_AFTER_READ : DEFAULT_DISAPPEAR_AFTER_SEND)
  );
  const [busy, setBusy] = useState(false);
  // not while a message request is pending (session-desktop setDisappearingMessagesByConvoId)
  if (!group && !canChange) return null;
  const effectiveMode: ExpirationMode = singleMode ? (timer ? singleMode : 'off') : mode;
  const options = singleMode ? [0, ...DISAPPEAR_AFTER_SEND_OPTIONS] : mode === 'deleteAfterRead' ? DISAPPEAR_AFTER_READ_OPTIONS : DISAPPEAR_AFTER_SEND_OPTIONS;
  const changed = effectiveMode !== convo.expirationMode || (effectiveMode !== 'off' && timer !== convo.expirationSeconds);
  const modeLabels: Record<ExpirationMode, { title: string; hint?: string }> = {
    off: { title: 'Off' },
    deleteAfterRead: { title: 'Disappear After Read', hint: tStripped('disappearingMessagesDisappearAfterReadDescription') },
    deleteAfterSend: { title: 'Disappear After Send', hint: tStripped('disappearingMessagesDisappearAfterSendDescription') },
  };
  return (
    <section class="settings-section" data-testid="disappearing-messages-settings">
      <h3 class="with-icon">
        <Timer size={18} /> Disappearing Messages
      </h3>
      {!singleMode && (
        <>
          <h4 class="muted small">Delete Type</h4>
          <p class="muted small">{t('disappearingMessagesDescription1')}</p>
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
                  <span>{modeLabels[m].title}</span>
                  {modeLabels[m].hint && <small class="muted">{modeLabels[m].hint}</small>}
                </span>
              </label>
            ))}
          </div>
        </>
      )}
      {(singleMode || mode !== 'off') && (
        <>
          <h4 class="muted small">Timer</h4>
          <div class="radio-list" role="radiogroup" data-testid="timer-options">
            {options.map(s => (
              <label class={`radio-row ${!canChange ? 'disabled' : ''}`} key={s}>
                <input type="radio" name="exp-timer" checked={timer === s} disabled={!canChange} onChange={() => setTimer(s)} />
                <span>{s ? formatTimer(s) : 'Off'}</span>
              </label>
            ))}
          </div>
        </>
      )}
      {group && (
        <p class="muted small">
          {t('disappearingMessagesDescription')}
          <br />
          {t('disappearingMessagesOnlyAdmins')}
        </p>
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
                await client.setExpiration(convoId, effectiveMode, effectiveMode === 'off' ? 0 : timer);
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

/** session-desktop MemberListItem localisedStatusFromMemberStatus (statuses as libsession get_status) */
function memberStatus(m: GroupMember): { text: string; failure: boolean } | null {
  if (m.removedStatus > 0) return { text: tStripped('groupPendingRemoval'), failure: false };
  if (m.admin) {
    switch (m.promotionStatus) {
      case 0:
        return null;
      case 1:
        return { text: tStripped('adminPromotionSent'), failure: false };
      case 2:
        return { text: tStripped('adminPromotionFailed'), failure: true };
      case 3:
        return { text: tStripped('adminPromotionNotSent'), failure: false };
      default:
        return { text: tStripped('adminPromotionStatusUnknown'), failure: false };
    }
  }
  switch (m.inviteStatus) {
    case 0:
      return null;
    case 1:
      return { text: tStripped('groupInviteSent'), failure: false };
    case 2:
      return { text: tStripped('groupInviteFailed'), failure: true };
    case 3:
      return { text: tStripped('groupInviteNotSent'), failure: false };
    default:
      return { text: tStripped('groupInviteStatusUnknown'), failure: false };
  }
}

function GroupSettings(props: { client: SessionClient; groupId: string }) {
  const { client, groupId } = props;
  const d = client.groups.describe(groupId)!;
  const groupName = client.displayName(groupId);
  const members = [...client.groups.membersOf(groupId)].sort(
    (a, b) => Number(b.admin) - Number(a.admin) || client.authorName(a.sessionId).localeCompare(client.authorName(b.sessionId))
  );
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(groupName);
  const [desc, setDesc] = useState(d.description ?? '');
  const [adding, setAdding] = useState(false);
  const [toAdd, setToAdd] = useState<Set<string>>(new Set());
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);
  const canManage = d.admin && !d.kicked && !d.destroyed;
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
            <h3>Edit Group</h3>
            <input class="input" value={name} maxLength={100} placeholder={tStripped('groupNameEnter')} onInput={e => setName((e.target as HTMLInputElement).value)} />
            <textarea class="input" rows={2} maxLength={600} placeholder={tStripped('groupDescriptionEnter')} value={desc} onInput={e => setDesc((e.target as HTMLTextAreaElement).value)} />
            <div class="row-end">
              <button class="btn ghost" onClick={() => setEditing(false)}>
                Cancel
              </button>
              <button
                class="btn primary"
                disabled={busy}
                onClick={() => {
                  if (!name.trim()) {
                    toast(tStripped('groupNameEnterPlease'), 'error');
                    return;
                  }
                  void run(async () => {
                    await client.groups.renameGroup(groupId, name, desc);
                    setEditing(false);
                  });
                }}
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <>
            {d.description && <p class="muted">{d.description}</p>}
            {canManage && (
              <div class="row">
                <button class="btn ghost small with-icon" onClick={() => setEditing(true)}>
                  <Pencil size={16} /> Edit Group
                </button>
                <label class="btn ghost small with-icon">
                  <Camera size={16} /> Set Group Display Picture
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={e => {
                      const f = (e.target as HTMLInputElement).files?.[0];
                      if (f)
                        void run(async () => {
                          const p = await prepareAvatar(f);
                          await client.groups.setGroupAvatar(groupId, p.data);
                        });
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
          <Users size={18} /> Group Members ({members.length})
        </h3>
        <div class="member-list">
          {members.map(m => {
            const status = memberStatus(m);
            const me = m.sessionId === client.sessionId;
            const memberName = me ? 'You' : client.authorName(m.sessionId);
            return (
              <div class="member-row" key={m.sessionId} data-testid="member-row">
                <ViewableAvatar client={client} id={m.sessionId} size={34} name={me ? client.account.displayName : m.name ?? client.authorName(m.sessionId)} />
                <span class="grow member-text">
                  <span>
                    {memberName}
                    {m.admin && (
                      <span class="role-badge admin">
                        <Crown size={12} /> Admin
                      </span>
                    )}
                  </span>
                  {status && <small class={status.failure ? 'danger-text' : 'muted'}>{status.text}</small>}
                </span>
                {canManage && !me && !m.admin && (
                  <span class="row">
                    <button
                      class="icon-btn small"
                      title="Promote"
                      aria-label="Promote"
                      onClick={() =>
                        confirmDialog({
                          title: 'Promote',
                          text: t('adminPromoteDescription', { name: memberName }),
                          confirm: 'Promote',
                          onConfirm: () => void run(() => client.groups.promote(groupId, m.sessionId)),
                        })
                      }
                    >
                      <Crown size={16} />
                    </button>
                    <button
                      class="icon-btn small danger"
                      title="Remove"
                      aria-label="Remove"
                      onClick={() =>
                        confirmDialog({
                          title: 'Remove Member',
                          text: t('groupRemoveDescription', { name: memberName, group_name: groupName }),
                          confirm: 'Remove',
                          danger: true,
                          onConfirm: () => void run(() => client.groups.removeMembers(groupId, [m.sessionId])),
                        })
                      }
                    >
                      <UserMinus size={16} />
                    </button>
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {canManage && !adding && (
          <button class="btn outline with-icon" onClick={() => setAdding(true)}>
            <UserPlus size={16} /> Invite Contacts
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
                disabled={busy || !(toAdd.size || parseIds(pasted).length)}
                onClick={() =>
                  void run(async () => {
                    await client.groups.addMembers(groupId, [...toAdd, ...parseIds(pasted)]);
                    setAdding(false);
                    setToAdd(new Set());
                    setPasted('');
                  })
                }
              >
                Invite
              </button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

/** actions listed in the settings panel itself (the rest is shown above it) */
const PANEL_ACTIONS = [
  'accept',
  'unblock',
  'block',
  'show-nts',
  'hide-nts',
  'invite',
  'copy-url',
  'ban',
  'unban',
  'clear-messages',
  'delete-conversation',
  'delete-contact',
  'decline',
  'decline-block',
  'leave-group',
  'delete-group',
  'leave-community',
];

export function ConversationSettings(props: { client: SessionClient; convoId: string; onClose: () => void; onClosed: () => void }) {
  const { client, convoId } = props;
  useClient(client);
  const convo = client.convos.get(convoId);
  if (!convo) return null;
  const group = isGroup(convoId);
  const community = isCommunityId(convoId);
  const blinded = isBlindedId(convoId);
  const nts = convoId === client.sessionId;
  const name = client.displayName(convoId);
  const gone = () => {
    props.onClose();
    props.onClosed();
  };
  const actions = conversationActions(client, convoId, { onGone: gone });
  const pin = actions.find(a => a.key === 'pin');
  const panelActions = actions.filter(a => PANEL_ACTIONS.includes(a.key));
  const canNickname = !group && !community && !nts && client.isFriend(convoId);
  return (
    <Modal title="Conversation Settings" onClose={props.onClose} wide class="side">
      <div class="profile-head">
        <ViewableAvatar client={client} id={convoId} size={72} name={name} />
        <div class="name with-icon" data-testid="settings-name">
          {name}
          {community && client.communities.isAdmin(convoId) && (
            <button
              class="icon-btn small"
              title={tStripped('updateCommunityInformation')}
              aria-label={tStripped('updateCommunityInformation')}
              data-testid="edit-community-details"
              onClick={() => showDialog(close => <EditCommunityDialog client={client} convoId={convoId} onClose={close} />)}
            >
              <Pencil size={16} />
            </button>
          )}
          {canNickname && (
            <button class="icon-btn small" title="Set Nickname" aria-label="Set Nickname" onClick={() => showNicknameDialog(client, convoId)}>
              <UserRoundPen size={16} />
            </button>
          )}
        </div>
        {!group && !community && !nts && !blinded && (
          <button class="mono small break link-btn with-icon" title="Copy Account ID" onClick={() => void copyText(convoId).then(() => toast('Copied'))}>
            {convoId} <Copy size={14} />
          </button>
        )}
        {blinded && (
          <>
            <span class="pill small">{tStripped('blindedId')}</span>
            <span class="mono small break selectable center-text">{convoId}</span>
            <span class="muted small center-text">{tStripped('tooltipBlindedIdCommunities')}</span>
          </>
        )}
      </div>
      {group && <GroupSettings client={client} groupId={convoId} />}
      {community && <CommunitySettings client={client} convoId={convoId} />}
      <NotificationSettings client={client} convoId={convoId} />
      <DisappearingSettings client={client} convoId={convoId} />
      {!group && !community && !nts && !blinded && (
        <section class="settings-section">
          <Toggle
            label="Auto-download Attachments"
            hint={tStripped('attachmentsAutoDownloadDescription')}
            checked={!!convo.autoDownload}
            onChange={v => client.setAutoDownload(convoId, v)}
          />
        </section>
      )}
      <section class="settings-section actions-section">
        {pin && (
          <button class="btn ghost with-icon" onClick={pin.onSelect}>
            {pin.icon && <pin.icon size={16} />} {pin.label}
          </button>
        )}
        {panelActions.map(a => (
          <button key={a.key} class={`btn ${a.danger ? 'danger-outline' : 'ghost'} with-icon`} onClick={a.onSelect} data-testid={`settings-${a.key}`}>
            {a.icon && <a.icon size={16} />} {a.label}
          </button>
        ))}
      </section>
    </Modal>
  );
}

// ------------------------------------------------------------------------------------ settings

type Tab = 'profile' | 'privacy' | 'notifications' | 'appearance' | 'security' | 'network';

export function SettingsDialog(props: {
  client: SessionClient;
  onClose: () => void;
  onLock: () => void;
  onAddAccount: () => void;
  onOpen: (id: string) => void;
  onRequests: () => void;
}) {
  const { client } = props;
  useClient(client);
  const [tab, setTab] = useState<Tab>('profile');
  const tabs: Array<{ id: Tab; label: string; icon: ComponentChild }> = [
    { id: 'profile', label: 'Profile', icon: <UserRound size={18} /> },
    { id: 'privacy', label: 'Privacy', icon: <Shield size={18} /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell size={18} /> },
    { id: 'appearance', label: tStripped('sessionAppearance'), icon: <Palette size={18} /> },
    { id: 'security', label: 'Security', icon: <Lock size={18} /> },
    { id: 'network', label: 'Network', icon: <Globe size={18} /> },
  ];
  return (
    <Modal title="Settings" onClose={props.onClose} wide class="settings">
      <div class="settings-layout">
        <nav class="settings-nav">
          {tabs.map(x => (
            <button key={x.id} class={tab === x.id ? 'active' : ''} onClick={() => setTab(x.id)}>
              {x.icon} {x.label}
            </button>
          ))}
          <button onClick={props.onRequests} data-testid="message-requests-settings-menu-item">
            <MessageSquareWarning size={18} /> Message Requests
          </button>
          <button onClick={() => props.onOpen(client.sessionId)}>
            <StickyNote size={18} /> Note to Self
          </button>
          <button data-testid="add-account-settings-menu-item" onClick={props.onAddAccount}>
            <UserPlus size={18} /> Add Account
          </button>
          <button class="lock" onClick={props.onLock}>
            <Lock size={18} /> Lock now
          </button>
        </nav>
        <div class="settings-content">
          {tab === 'profile' && <ProfileTab client={client} />}
          {tab === 'privacy' && <PrivacyTab client={client} />}
          {tab === 'notifications' && <NotificationsTab client={client} />}
          {tab === 'appearance' && <AppearanceTab client={client} />}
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
        <ViewableAvatar client={client} id={client.sessionId} size={96} name={client.account.displayName} />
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
          <button class="btn outline small with-icon" onClick={() => void copyText(client.sessionId).then(() => toast('Copied'))}>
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
        <Toggle label="Read Receipts" hint={tStripped('readReceiptsDescription')} checked={s.readReceipts} onChange={v => client.updateSettings({ readReceipts: v })} />
        <Toggle label="Typing Indicators" hint={tStripped('typingIndicatorsDescription')} checked={s.typingIndicators} onChange={v => client.updateSettings({ typingIndicators: v })} />
        <Toggle
          label="Remove metadata from photos and videos"
          hint="Strips EXIF (camera, GPS location) from photos and location/metadata boxes from MP4/MOV videos before sending."
          checked={s.stripMetadata}
          onChange={v => client.updateSettings({ stripMetadata: v })}
        />
        <p class="muted small">Media and files from a 1:1 chat are only downloaded after you choose to download them (or turn on “Auto-download Attachments” for that chat).</p>
      </section>
      <section class="settings-section">
        <h3 class="small">{tStripped('sessionMessageRequests')}</h3>
        <Toggle
          label={tStripped('messageRequestsCommunities')}
          hint={tStripped('messageRequestsCommunitiesDescription')}
          checked={s.communityMessageRequests}
          onChange={v => client.setCommunityMessageRequests(v)}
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
      <h4 class="muted small">Notification Content</h4>
      <p class="muted small">{t('notificationsContentDescription')}</p>
      <div class="radio-list">
        {(
          [
            ['message', 'Name and Content'],
            ['name', 'Name Only'],
            ['none', 'No Name or Content'],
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
        <p class="muted small">
          Every account in this browser has its own app password. Your accounts are listed on the left: the first time you open one, it asks for its app
          password; then it stays open, receiving messages, until you lock Session Web. Locking locks all of them.
        </p>
      </section>
      <section class="settings-section" data-testid="account-list-setting">
        <h3 class="with-icon">
          <Users size={18} /> Account list
        </h3>
        <Toggle
          label="List this account with my other accounts"
          hint={
            client.settings.listWithOtherAccounts
              ? 'Your accounts that are open together list each other in the sidebar, also while they are locked. The list is kept encrypted in each account.'
              : 'This account is kept separate: it is not listed in your other accounts, and lists none of them. Someone who can open another account does not see that this one exists.'
          }
          checked={client.settings.listWithOtherAccounts}
          onChange={v => client.updateSettings({ listWithOtherAccounts: v })}
        />
      </section>
      <DuressSection client={client} />
      <section class="settings-section" data-testid="blocked-contacts">
        <h3 class="with-icon">
          <UserRoundX size={18} /> Blocked Contacts
        </h3>
        {blocked.length === 0 && <p class="muted small">{t('blockBlockedNone')}</p>}
        {blocked.map(c => (
          <div class="member-row" key={c.id}>
            <ViewableAvatar client={client} id={c.id} size={30} />
            <span class="grow">{client.displayName(c.id)}</span>
            <button class="btn ghost small" onClick={() => showUnblockDialog(client, c.id)}>
              Unblock
            </button>
          </div>
        ))}
      </section>
      <section class="settings-section">
        <h3 class="danger-text">Remove account from this browser</h3>
        <p class="muted small">
          Deletes this account's encrypted data stored here (keys, messages, media, duress passwords). The account keeps working on your other devices, and
          other accounts in this browser are not affected.
        </p>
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
          text="All local data of this account (keys, messages, media) is deleted. Make sure you have your recovery password."
          confirm="Remove"
          danger
          onClose={() => setConfirmWipe(false)}
          onConfirm={async () => {
            await session.removeFromBrowser(client).catch(e => toast((e as Error).message, 'error'));
            // another account that is open is shown; with none, the start screen
            if (!session.active) location.reload();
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
  const relay = session.transportOf(client)?.status ?? { relay: null, state: 'idle' as const };
  return (
    <div>
      <section class="settings-section">
        <h3 class="with-icon">
          <Globe size={18} /> Relay
        </h3>
        <p class="muted small">
          Browsers cannot connect to Session's service nodes directly, so a relay passes the encrypted connections on. It sees your IP address and which nodes
          this browser connects to, but cannot read anything: TLS is done here in the browser, and inside it Session's onion encryption.
        </p>
        <p class="small" data-testid="relay-status">
          {relay.state === 'connected' ? (
            <>
              Connected through <span class="mono">{relay.relay}</span>
            </>
          ) : relay.state === 'failed' ? (
            <span class="error-text">{relay.error}</span>
          ) : (
            'Not connected right now'
          )}
        </p>
        <RelaySettings value={{ relayMode: client.settings.relayMode, customRelays: client.settings.customRelays }} onChange={c => client.updateSettings(c)} />
      </section>
      <section class="settings-section">
        <h3 class="with-icon">
          <Route size={18} /> Onion paths
        </h3>
        <p class="muted small">Requests leave your browser through the relay to a guard node, then hop through two more service nodes before reaching their destination. Each hop only knows the previous and next hop.</p>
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
          Service nodes known: {client.net.poolSize}
          {client.net.poolSource ? ` (${client.net.poolSource === 'snodes' ? 'list agreed on by 3 service nodes' : 'list from a seed node'})` : ''} · onion requests sent:{' '}
          {stats.onionRequests} · failures: {stats.failures}
        </p>
        <p class="muted small">Every request is built and encrypted in this browser; the relay only passes encrypted bytes on to the node this browser picked.</p>
      </section>
    </div>
  );
}
