// Conversation actions with the conditions, confirmations and wording of Session Desktop
// (components/menu/ConversationListItemContextMenu.tsx, components/menuAndSettingsHooks/*).
import { useState } from 'preact/hooks';
import type { SessionClient } from '../client/client';
import { isGroupId } from '../core/groups';
import { isBlindedId, isCommunityId } from '../core/sogs';
import { Modal, confirmDialog, showDialog, toast, type MenuItem } from './components';
import { t, tStripped } from './strings';
import { copyText } from './util';
import { Bell, Copy, Eraser, Eye, EyeOff, LogOut, Mail, MailOpen, Pin, PinOff, Trash2, UserRoundCheck, UserRoundPen, UserRoundPlus, UserRoundX, Volume2, VolumeOff } from './icons';
import type { NotifySetting } from '../client/types';
import { InviteToCommunityDialog } from './dialogs';

export function showBlockDialog(client: SessionClient, id: string, onDone?: () => void) {
  const name = client.displayName(id);
  confirmDialog({
    title: 'Block',
    text: t('blockDescription', { name }),
    confirm: 'Block',
    danger: true,
    onConfirm: () => {
      client.setBlocked(id, true);
      toast(tStripped('blockBlockedUser', { name }));
      onDone?.();
    },
  });
}

export function showUnblockDialog(client: SessionClient, id: string) {
  const name = client.displayName(id);
  confirmDialog({
    title: 'Unblock',
    text: t('blockUnblockName', { name }),
    confirm: 'Unblock',
    onConfirm: () => {
      client.setBlocked(id, false);
      toast(tStripped('blockUnblockedUser', { name }));
    },
  });
}

/** "Click to download media": trusting a 1:1 chat makes its files download automatically. */
export function showAutoDownloadDialog(client: SessionClient, convoId: string) {
  confirmDialog({
    title: 'Auto Download',
    text: t('attachmentsAutoDownloadModalDescription', { conversation_name: client.displayName(convoId) }),
    confirm: 'Yes',
    cancel: 'No',
    onConfirm: () => client.setAutoDownload(convoId, true),
  });
}

/** Delete (or block) a message request or a group invite. */
export function showDeclineDialog(client: SessionClient, id: string, block: boolean, onGone?: () => void) {
  const group = isGroupId(id);
  const inviter = group ? client.groups.get(id)?.invitedBy : undefined;
  const text = group
    ? block && inviter
      ? t('blockDescription', { name: client.displayName(inviter) })
      : t('groupInviteDelete')
    : block
      ? t('blockDescription', { name: client.displayName(id) })
      : t('messageRequestsDelete');
  confirmDialog({
    title: block ? 'Block' : 'Delete',
    text,
    confirm: block ? 'Block' : 'Delete',
    danger: true,
    onConfirm: () => {
      onGone?.();
      void client.declineRequest(id, block).catch(e => toast((e as Error).message, 'error'));
    },
  });
}

export function acceptRequest(client: SessionClient, id: string) {
  void client.acceptRequest(id).catch(e => toast((e as Error).message, 'error'));
}

export function showNicknameDialog(client: SessionClient, id: string) {
  showDialog(close => <NicknameDialog client={client} id={id} onClose={close} />);
}

function NicknameDialog(props: { client: SessionClient; id: string; onClose: () => void }) {
  const { client, id } = props;
  const c = client.convos.get(id);
  const [value, setValue] = useState(c?.nickname ?? '');
  const realName = c?.name || `(${id.slice(0, 4)}...${id.slice(-4)})`;
  return (
    <Modal title="Set Nickname" onClose={props.onClose}>
      <p class="muted confirm-text">{t('nicknameDescription', { name: realName })}</p>
      <form
        onSubmit={e => {
          e.preventDefault();
          if (!value.trim()) return;
          client.setNickname(id, value);
          props.onClose();
        }}
      >
        <input class="input" maxLength={100} placeholder="Enter nickname" value={value} onInput={e => setValue((e.target as HTMLInputElement).value)} autoFocus data-testid="nickname-input" />
        <div class="row-end">
          {c?.nickname && (
            <button
              type="button"
              class="btn ghost"
              onClick={() => {
                client.setNickname(id, '');
                props.onClose();
              }}
            >
              Remove Nickname
            </button>
          )}
          <button class="btn primary" disabled={!value.trim()}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** session-desktop NotificationForConvoMenuItem: All Messages, Mentions Only, Mute (the one set is greyed) */
export function notificationsItem(client: SessionClient, id: string): MenuItem | null {
  if (!client.canSetNotify(id)) return null;
  const current = client.notifySetting(id);
  const opt = (value: NotifySetting, label: string, icon: MenuItem['icon']): MenuItem => ({
    key: `notify-${value}`,
    label,
    icon,
    disabled: current === value,
    onSelect: () => client.setNotify(id, value),
  });
  return {
    key: 'notifications',
    label: tStripped('sessionNotifications'),
    icon: current === 'disabled' ? VolumeOff : current === 'mentions_only' ? Bell : Volume2,
    onSelect: () => undefined,
    children: [opt('all', tStripped('notificationsAllMessages'), Volume2), opt('mentions_only', tStripped('notificationsMentionsOnly'), Bell), opt('disabled', tStripped('notificationsMute'), VolumeOff)],
  };
}

/** session-desktop useShowLeaveCommunityCb */
export function showLeaveCommunityDialog(client: SessionClient, id: string, onGone?: () => void) {
  confirmDialog({
    title: tStripped('communityLeave'),
    text: t('groupLeaveDescription', { group_name: client.displayName(id) }),
    confirm: 'Leave',
    danger: true,
    onConfirm: () => {
      onGone?.();
      void client.leaveCommunity(id).catch(e => toast((e as Error).message, 'error'));
    },
  });
}

/** session-desktop useShowCopyCommunityUrlCb: the full URL, with the server's public key */
export function copyCommunityUrl(client: SessionClient, id: string) {
  const url = client.communities.url(id);
  if (url) void copyText(url).then(() => toast(tStripped('copied')));
}

/**
 * session-desktop BanOrUnBanUserDialog: moderators ban someone (from a message: also "Ban and
 * Delete All"), or lift a ban by Account ID.
 */
export function showBanDialog(client: SessionClient, convoId: string, kind: 'ban' | 'unban', who?: string) {
  showDialog(close => <BanDialog client={client} convoId={convoId} kind={kind} who={who} onClose={close} />);
}

function BanDialog(props: { client: SessionClient; convoId: string; kind: 'ban' | 'unban'; who?: string; onClose: () => void }) {
  const { client, convoId, kind, who } = props;
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const ban = kind === 'ban';
  const title = tStripped(ban ? 'banUser' : 'banUnbanUser');
  const run = async (deleteAll: boolean) => {
    const target = (who ?? value).trim().toLowerCase();
    if (!/^(05|15|25)[0-9a-f]{64}$/.test(target)) {
      toast(tStripped('accountIdErrorInvalid'), 'error');
      return;
    }
    setBusy(true);
    try {
      if (ban) await client.communities.ban(convoId, target, deleteAll);
      else await client.communities.unban(convoId, target);
      toast(tStripped(ban ? 'banUserBanned' : 'banUnbanUserUnbanned'));
      props.onClose();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={title} onClose={props.onClose}>
      {who ? (
        <p class="muted confirm-text">
          {t('communityBanDescription')}
          <span class="block mono small break">{`${client.authorName(who)} ${who}`}</span>
        </p>
      ) : (
        <>
          <p class="muted confirm-text">{ban ? t('communityBanDescription') : t('banUnbanUserDescription')}</p>
          <input class="input mono" placeholder="Account ID" value={value} onInput={e => setValue((e.target as HTMLInputElement).value)} autoFocus data-testid="ban-user-input" />
        </>
      )}
      <div class="row-end">
        <button class="btn ghost" onClick={props.onClose}>
          Cancel
        </button>
        {ban && who && (
          <button class="btn danger" disabled={busy} onClick={() => void run(true)} data-testid="ban-user-delete-all-confirm-button">
            {tStripped('banDeleteAll')}
          </button>
        )}
        <button class={`btn ${ban ? 'danger' : 'primary'}`} disabled={busy || (!who && !value.trim())} onClick={() => void run(false)} data-testid={ban ? 'ban-user-confirm-button' : 'unban-user-confirm-button'}>
          {title}
        </button>
      </div>
    </Modal>
  );
}

/** session-desktop acceptOpenGroupInvitation: "Are you sure you want to join …?", then the community opens */
export function showJoinCommunityInvite(client: SessionClient, invite: { name: string; url?: string }, onJoined?: (id: string) => void) {
  if (!invite.url) return;
  const url = invite.url;
  const existing = (() => {
    try {
      const u = new URL(url.replace(/\?public_key=.*$/, ''));
      const room = u.pathname.split('/').filter(Boolean).pop() ?? '';
      return client.communities.find(`${u.protocol}//${u.host}`, room);
    } catch {
      return undefined;
    }
  })();
  if (existing) {
    onJoined?.(existing.id);
    return;
  }
  confirmDialog({
    title: tStripped('communityJoin'),
    text: tStripped('communityJoinDescription', { community_name: invite.name || tStripped('communityUnknown') }),
    confirm: tStripped('join'),
    onConfirm: () => {
      void client.communities
        .join(url)
        .then(id => {
          toast(tStripped('communityJoined'));
          onJoined?.(id);
        })
        .catch(e => toast(communityErrorText(e), 'error'));
    },
  });
}

/** what a failed join says (session-desktop's wording, and why) */
export function communityErrorText(e: unknown): string {
  const err = e as { kind?: string; message: string; detail?: string };
  if (err.kind === 'invalid') return `${tStripped('communityEnterUrlErrorInvalid')}: ${tStripped('communityEnterUrlErrorInvalidDescription')}`;
  if (err.kind === 'joined') return tStripped('communityJoinedAlready');
  if (err.kind === 'failed') return `${tStripped('communityJoinError')}${err.detail ? `: ${err.detail}` : ''}`;
  return err.message;
}

export type ActionContext = {
  /** the "Message Requests" list is shown (some actions are not offered there) */
  inRequests?: boolean;
  /** the conversation was deleted, declined or left (close it) */
  onGone?: () => void;
};

/** session-desktop ConversationListItemContextMenu for a community, in its order */
function communityActions(client: SessionClient, id: string, ctx: ActionContext): Array<MenuItem> {
  const c = client.convos.get(id)!;
  const name = client.displayName(id);
  const unread = c.unread > 0 || !!c.markedUnread;
  const pinned = c.priority > 0;
  const items: Array<MenuItem> = [
    { key: 'pin', label: pinned ? 'Unpin' : 'Pin', icon: pinned ? PinOff : Pin, onSelect: () => client.setPinned(id, !pinned) },
    { key: 'copy-url', label: tStripped('communityUrlCopy'), icon: Copy, onSelect: () => copyCommunityUrl(client, id) },
  ];
  const notifications = notificationsItem(client, id);
  if (notifications) items.push(notifications);
  if (unread) items.push({ key: 'mark-read', label: 'Mark read', icon: MailOpen, onSelect: () => client.markRead(id) });
  else items.push({ key: 'mark-unread', label: 'Mark unread', icon: Mail, onSelect: () => client.setMarkedUnread(id, true) });
  items.push({ key: 'invite', label: tStripped('membersInvite'), icon: UserRoundPlus, onSelect: () => showDialog(close => <InviteToCommunityDialog client={client} convoId={id} onClose={close} />) });
  items.push({ key: 'leave-community', label: tStripped('communityLeave'), icon: LogOut, danger: true, onSelect: () => showLeaveCommunityDialog(client, id, ctx.onGone) });
  if (client.communities.isModerator(id)) {
    items.push({ key: 'ban', label: tStripped('banUser'), icon: UserRoundX, danger: true, onSelect: () => showBanDialog(client, id, 'ban') });
    items.push({ key: 'unban', label: tStripped('banUnbanUser'), icon: UserRoundCheck, danger: true, onSelect: () => showBanDialog(client, id, 'unban') });
  }
  items.push({
    key: 'clear-messages',
    label: 'Clear All Messages',
    icon: Eraser,
    danger: true,
    onSelect: () =>
      confirmDialog({
        title: 'Clear All Messages',
        text: t('clearMessagesCommunityUpdated', { community_name: name }),
        confirm: 'Clear',
        danger: true,
        onConfirm: () => client.clearMessages(id),
      }),
  });
  return items;
}

/** The actions offered for a conversation, in session-desktop's order. */
export function conversationActions(client: SessionClient, id: string, ctx: ActionContext = {}): Array<MenuItem> {
  const c = client.convos.get(id);
  if (!c) return [];
  if (isCommunityId(id)) return communityActions(client, id, ctx);
  const group = isGroupId(id);
  const isMe = id === client.sessionId;
  const isPrivate = !group;
  const incoming = client.isIncomingRequest(id);
  const friend = isMe || client.isFriend(id);
  const g = group ? client.groups.get(id) : undefined;
  const kicked = !!g?.kicked;
  const destroyed = !!g?.destroyed;
  const name = client.displayName(id);
  const unread = c.unread > 0 || !!c.markedUnread;
  const items: Array<MenuItem> = [];

  if (!ctx.inRequests && (!isPrivate || friend) && !(group && !g)) {
    const pinned = c.priority > 0;
    items.push({ key: 'pin', label: pinned ? 'Unpin' : 'Pin', icon: pinned ? PinOff : Pin, onSelect: () => client.setPinned(id, !pinned) });
  }
  if (incoming) items.push({ key: 'accept', label: 'Accept', icon: UserRoundCheck, onSelect: () => acceptRequest(client, id) });
  // (session-desktop useCopyAccountId: not for blinded IDs)
  if (isPrivate && !isBlindedId(id)) items.push({ key: 'copy-id', label: 'Copy Account ID', icon: Copy, onSelect: () => void copyText(id).then(() => toast('Copied')) });
  const notifications = ctx.inRequests ? null : notificationsItem(client, id);
  if (notifications) items.push(notifications);
  if (!incoming && unread) items.push({ key: 'mark-read', label: 'Mark read', icon: MailOpen, onSelect: () => client.markRead(id) });
  if (!ctx.inRequests && !unread && (!isPrivate || friend)) items.push({ key: 'mark-unread', label: 'Mark unread', icon: Mail, onSelect: () => client.setMarkedUnread(id, true) });
  if (!isMe && isPrivate && friend) items.push({ key: 'nickname', label: 'Set Nickname', icon: UserRoundPen, onSelect: () => showNicknameDialog(client, id) });
  if (isMe && !c.hidden) {
    items.push({
      key: 'hide-nts',
      label: 'Hide Note to Self',
      icon: EyeOff,
      onSelect: () =>
        confirmDialog({
          title: 'Hide Note to Self',
          text: t('noteToSelfHideDescription'),
          confirm: 'Hide',
          danger: true,
          onConfirm: () => {
            client.setHidden(id, true);
            ctx.onGone?.();
          },
        }),
    });
  }
  if (isMe && c.hidden) {
    items.push({
      key: 'show-nts',
      label: 'Show Note to Self',
      icon: Eye,
      onSelect: () =>
        confirmDialog({
          title: 'Show Note to Self',
          text: t('showNoteToSelfDescription'),
          confirm: 'Show',
          onConfirm: () => client.setHidden(id, false),
        }),
    });
  }
  // (session-desktop useShowBlockUnblock: not for blinded IDs)
  if (!isMe && isPrivate && !incoming && !isBlindedId(id)) {
    items.push(
      c.blocked
        ? { key: 'unblock', label: 'Unblock', icon: UserRoundCheck, onSelect: () => showUnblockDialog(client, id) }
        : { key: 'block', label: 'Block', icon: UserRoundX, danger: true, onSelect: () => showBlockDialog(client, id) }
    );
  }
  if (incoming && !client.isFriend(id)) {
    items.push({ key: 'decline', label: 'Delete', icon: Trash2, danger: true, onSelect: () => showDeclineDialog(client, id, false, ctx.onGone) });
    items.push({ key: 'decline-block', label: 'Block', icon: UserRoundX, danger: true, onSelect: () => showDeclineDialog(client, id, true, ctx.onGone) });
  }
  if (isPrivate && !incoming && !isMe) {
    items.push({
      key: 'delete-conversation',
      label: 'Delete Conversation',
      icon: Trash2,
      danger: true,
      onSelect: () =>
        confirmDialog({
          title: 'Delete Conversation',
          text: t('deleteConversationDescription', { name }),
          confirm: 'Delete',
          danger: true,
          onConfirm: () => {
            client.deleteConversation(id);
            ctx.onGone?.();
          },
        }),
    });
    if (!isBlindedId(id)) items.push({
      key: 'delete-contact',
      label: 'Delete Contact',
      icon: UserRoundX,
      danger: true,
      onSelect: () =>
        confirmDialog({
          title: 'Delete Contact',
          text: t('deleteContactDescription', { name }),
          confirm: 'Delete',
          danger: true,
          onConfirm: () => {
            client.deleteContact(id);
            ctx.onGone?.();
          },
        }),
    });
  }
  if (group && g && !ctx.inRequests && !g.invitePending) {
    const admin = client.groups.isAdmin(id);
    const run = (fn: () => Promise<void>) => {
      ctx.onGone?.();
      void fn().catch(e => toast((e as Error).message, 'error'));
    };
    if (kicked || destroyed) {
      items.push({
        key: 'delete-group',
        label: 'Delete Group',
        icon: Trash2,
        danger: true,
        onSelect: () =>
          confirmDialog({
            title: 'Delete Group',
            text: t('groupDeleteDescriptionMember', { group_name: name }),
            confirm: 'Delete Group',
            danger: true,
            onConfirm: () => run(() => client.groups.leaveGroup(id)),
          }),
      });
    } else {
      const lastAdmin = admin && client.groups.membersOf(id).filter(m => m.admin).length <= 1;
      if (!lastAdmin) {
        items.push({
          key: 'leave-group',
          label: 'Leave Group',
          icon: LogOut,
          danger: true,
          onSelect: () =>
            confirmDialog({
              title: 'Leave Group',
              text: t('groupLeaveDescription', { group_name: name }),
              confirm: 'Leave Group',
              danger: true,
              onConfirm: () => run(() => client.groups.leaveGroup(id)),
            }),
        });
      }
      if (admin) {
        items.push({
          key: 'delete-group',
          label: 'Delete Group',
          icon: Trash2,
          danger: true,
          onSelect: () =>
            confirmDialog({
              title: 'Delete Group',
              text: t('groupDeleteDescription', { group_name: name }),
              confirm: 'Delete Group',
              danger: true,
              onConfirm: () => run(() => client.groups.destroyGroup(id)),
            }),
        });
      }
    }
  }
  if (!kicked) {
    items.push({
      key: 'clear-messages',
      label: 'Clear All Messages',
      icon: Eraser,
      danger: true,
      onSelect: () =>
        confirmDialog({
          title: 'Clear All Messages',
          text: isMe
            ? t('clearMessagesNoteToSelfDescriptionUpdated')
            : group
              ? t('clearMessagesGroupDescriptionUpdated', { group_name: name })
              : t('clearMessagesChatDescriptionUpdated', { name }),
          confirm: 'Clear',
          danger: true,
          onConfirm: () => client.clearMessages(id),
        }),
    });
  }
  return items;
}
