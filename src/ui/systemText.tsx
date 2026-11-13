// Text of control/system messages, built like session-desktop (models/timerNotifications.ts,
// models/groupUpdate.ts, message-item/*Notification.tsx) from the official strings.
import type { ComponentChildren } from 'preact';
import type { SessionClient } from '../client/client';
import type { Message } from '../client/types';
import { formatTimer } from '../client/types';
import { isGroupId } from '../core/groups';
import { t, tStripped, type Args, type Token } from './strings';
import { snippetFor } from './util';

type Tr = { token: Token; args?: Args } | { text: string };

/** session-desktop usAndXOthers: are we in the list, and who else (sorted by Account ID) */
function usAndOthers(client: SessionClient, ids: Array<string>) {
  const others = ids.filter(x => x !== client.sessionId).sort();
  return { us: others.length !== ids.length, names: others.map(x => client.authorName(x)) };
}

function groupUpdateTr(client: SessionClient, m: Message): Tr {
  const u = m.update;
  if (!u) return { text: `${m.outgoing ? 'You' : client.authorName(m.author)} ${m.body ?? 'updated the group'}.` };
  switch (u.type) {
    case 'added': {
      const { us, names } = usAndOthers(client, u.ids ?? []);
      if (us) {
        if (!names.length) return { token: 'groupInviteYou' };
        return names.length === 1 ? { token: 'groupInviteYouAndOtherNew', args: { other_name: names[0] } } : { token: 'groupInviteYouAndMoreNew', args: { count: names.length } };
      }
      if (!names.length) return { token: 'groupUpdated' };
      if (names.length === 1) return { token: 'groupMemberNew', args: { name: names[0] } };
      if (names.length === 2) return { token: 'groupMemberNewTwo', args: { name: names[0], other_name: names[1] } };
      return { token: 'groupMemberNewMultiple', args: { name: names[0], count: names.length - 1 } };
    }
    case 'removed': {
      const { us, names } = usAndOthers(client, u.ids ?? []);
      if (us) {
        if (!names.length) return { token: 'groupRemovedYouGeneral' };
        return names.length === 1 ? { token: 'groupRemovedYouTwo', args: { other_name: names[0] } } : { token: 'groupRemovedYouMultiple', args: { count: names.length } };
      }
      if (!names.length) return { token: 'groupUpdated' };
      if (names.length === 1) return { token: 'groupRemoved', args: { name: names[0] } };
      if (names.length === 2) return { token: 'groupRemovedTwo', args: { name: names[0], other_name: names[1] } };
      return { token: 'groupRemovedMultiple', args: { name: names[0], count: names.length - 1 } };
    }
    case 'promoted': {
      const { us, names } = usAndOthers(client, u.ids ?? []);
      if (us) {
        if (!names.length) return { token: 'groupPromotedYou' };
        return names.length === 1 ? { token: 'groupPromotedYouTwo', args: { other_name: names[0] } } : { token: 'groupPromotedYouMultiple', args: { count: names.length } };
      }
      if (!names.length) return { token: 'groupUpdated' };
      if (names.length === 1) return { token: 'adminPromotedToAdmin', args: { name: names[0] } };
      if (names.length === 2) return { token: 'adminTwoPromotedToAdmin', args: { name: names[0], other_name: names[1] } };
      return { token: 'adminMorePromotedToAdmin', args: { name: names[0], count: names.length - 1 } };
    }
    case 'left': {
      const who = u.ids?.[0] ?? m.author;
      return who === client.sessionId ? { token: 'groupMemberYouLeft' } : { token: 'groupMemberLeft', args: { name: client.authorName(who) } };
    }
    case 'name':
      return u.name ? { token: 'groupNameNew', args: { group_name: u.name } } : { token: 'groupNameUpdated' };
    case 'avatar':
      return { token: 'groupDisplayPictureUpdated' };
  }
}

function systemTr(client: SessionClient, m: Message): Tr {
  const us = m.author === client.sessionId;
  const name = client.authorName(m.author);
  switch (m.kind) {
    case 'expiration-update': {
      const group = isGroupId(m.convoId);
      if (!m.expirationMode || m.expirationMode === 'off' || !m.expirationSeconds) {
        if (group) return us ? { token: 'disappearingMessagesTurnedOffYouGroup' } : { token: 'disappearingMessagesTurnedOffGroup', args: { name } };
        return us ? { token: 'disappearingMessagesTurnedOffYou' } : { token: 'disappearingMessagesTurnedOff', args: { name } };
      }
      const args = { time: formatTimer(m.expirationSeconds), disappearing_messages_type: m.expirationMode === 'deleteAfterRead' ? 'read' : 'sent' };
      return us ? { token: 'disappearingMessagesSetYou', args } : { token: 'disappearingMessagesSet', args: { ...args, name } };
    }
    case 'call':
      return { token: 'callsMissedCallFrom', args: { name } };
    case 'media-saved':
      return { token: 'attachmentsMediaSaved', args: { name } };
    case 'screenshot':
      return { token: 'screenshotTaken', args: { name } };
    case 'request-accepted':
      return us ? { token: 'messageRequestYouHaveAccepted', args: { name: client.displayName(m.convoId) } } : { token: 'messageRequestsAccepted' };
    case 'group-invite': {
      const groupName = m.invite?.name || client.displayName(m.convoId);
      const admin = client.groups.isAdmin(m.convoId);
      if (!us && m.author) {
        return admin ? { token: 'groupInviteReinvite', args: { name, group_name: groupName } } : { token: 'messageRequestGroupInvite', args: { name, group_name: groupName } };
      }
      return admin ? { token: 'groupInviteReinviteYou', args: { group_name: groupName } } : { token: 'groupInviteYou' };
    }
    case 'group-update':
      return groupUpdateTr(client, m);
    case 'group-kicked':
      return { token: 'groupRemovedYouGeneral' };
    case 'group-destroyed':
      return { token: 'groupDeletedMemberDescription', args: { group_name: client.displayName(m.convoId) } };
    case 'unsupported':
      return { token: 'messageUnsupported' };
    default:
      return { text: m.body ?? '' };
  }
}

export function systemContent(client: SessionClient, m: Message): ComponentChildren {
  const tr = systemTr(client, m);
  return 'text' in tr ? tr.text : t(tr.token, tr.args);
}

export function systemPlainText(client: SessionClient, m: Message): string {
  const tr = systemTr(client, m);
  return 'text' in tr ? tr.text : tStripped(tr.token, tr.args);
}

/** One-line preview of a message (conversation list, quotes). */
export function previewText(client: SessionClient, m: Message): string {
  if (m.kind === 'visible' || m.kind === 'community-invite' || m.deleted) return m.deleted ? snippetFor(m) : client.withMentionNames(snippetFor(m));
  return systemPlainText(client, m);
}
