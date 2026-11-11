// Conversation actions with the conditions, confirmations and wording of Session Desktop
// (components/menu/ConversationListItemContextMenu.tsx, components/menuAndSettingsHooks/*).
import { useState } from 'preact/hooks';
import type { SessionClient } from '../client/client';
import { isGroupId } from '../core/groups';
import { Modal, confirmDialog, showDialog, toast, type MenuItem } from './components';
import { t, tStripped } from './strings';
import { copyText } from './util';
import { Copy, Eraser, Eye, EyeOff, LogOut, Mail, MailOpen, Pin, PinOff, Trash2, UserRoundCheck, UserRoundPen, UserRoundX } from './icons';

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

export type ActionContext = {
  /** the "Message Requests" list is shown (some actions are not offered there) */
  inRequests?: boolean;
  /** the conversation was deleted, declined or left (close it) */
  onGone?: () => void;
};

/** The actions offered for a conversation, in session-desktop's order. */
export function conversationActions(client: SessionClient, id: string, ctx: ActionContext = {}): Array<MenuItem> {
  const c = client.convos.get(id);
  if (!c) return [];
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
  if (isPrivate) items.push({ key: 'copy-id', label: 'Copy Account ID', icon: Copy, onSelect: () => void copyText(id).then(() => toast('Copied')) });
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
  if (!isMe && isPrivate && !incoming) {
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
    items.push({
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
