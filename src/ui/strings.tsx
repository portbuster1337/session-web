// English UI strings of the official Session apps, taken verbatim from
// session-foundation/session-localization (generated/english.ts, GPL-3.0), so that Session Web
// reads exactly like Session Desktop, Android and iOS.
import type { ComponentChildren } from 'preact';

const EN = {
  accept: 'Accept',
  accountIDCopy: 'Copy Account ID',
  accountIdCopied: 'Account ID Copied',
  accountIdErrorInvalid: 'This Account ID is invalid. Please check and try again.',
  accountIdOrOnsEnter: 'Enter Account ID or ONS',
  admin: 'Admin',
  adminCannotBeRemoved: 'Admins cannot be removed.',
  adminPromoteDescription: 'Are you sure you want to promote <b>{name}</b> to admin? Admins cannot be removed.',
  adminPromotionFailed: 'Admin promotion failed',
  adminPromotionNotSent: 'Promotion not sent',
  adminPromotionSent: 'Admin promotion sent',
  adminPromotionStatusUnknown: 'Promotion status unknown',
  contactNone: "You don't have any contacts yet",
  create: 'Create',
  groupNameEnterPlease: 'Please enter a group name.',
  notificationsContentDescription: 'The information shown in notifications.',
  disappearingMessages: 'Disappearing Messages',
  disappearingMessagesDeleteType: 'Delete Type',
  disappearingMessagesDescription: 'This setting applies to everyone in this conversation.',
  disappearingMessagesDescription1: 'This setting applies to messages you send in this conversation.',
  disappearingMessagesDisappearAfterRead: 'Disappear After Read',
  disappearingMessagesDisappearAfterReadDescription: 'Messages delete after they have been read.',
  disappearingMessagesDisappearAfterSend: 'Disappear After Send',
  disappearingMessagesDisappearAfterSendDescription: 'Messages delete after they have been sent.',
  disappearingMessagesOnlyAdmins: 'Only group admins can change this setting.',
  disappearingMessagesTimer: 'Timer',
  groupCreate: 'Create Group',
  groupDescriptionEnter: 'Enter a group description',
  groupEdit: 'Edit Group',
  groupInviteFailed: 'Invite failed',
  groupInviteNotSent: 'Invite not sent',
  groupInviteSent: 'Invite sent',
  groupInviteStatusUnknown: 'Invite status unknown',
  groupMembers: 'Group Members',
  groupNameEnter: 'Enter a group name',
  groupPendingRemoval: 'Pending removal',
  groupRemoveDescription: 'Would you like to remove <b>{name}</b> from <b>{group_name}</b>?',
  groupSetDisplayPicture: 'Set Group Display Picture',
  membersInvite: 'Invite Contacts',
  messageNewDescriptionDesktop: "Start a new conversation by entering your friend's Account ID or ONS.",
  off: 'Off',
  onsErrorNotRecognized: "We couldn't recognize this ONS. Please check it and try again.",
  onsErrorUnableToSearch: 'We were unable to search for this ONS. Please try again later.',
  promote: 'Promote',
  readReceipts: 'Read Receipts',
  readReceiptsDescription: 'Show read receipts for all messages you send and receive.',
  remove: 'Remove',
  set: 'Set',
  typingIndicators: 'Typing Indicators',
  typingIndicatorsDescription: 'See and share typing indicators.',
  you: 'You',
  attachmentsAutoDownload: 'Auto-download Attachments',
  attachmentsAutoDownloadDescription: 'Automatically download media and files from this chat.',
  attachmentsExpired: 'Attachment expired',
  blockBlockedNone: 'No blocked contacts',
  conversationsBlockedContacts: 'Blocked Contacts',
  copied: 'Copied',
  groupNameUpdated: 'Group name updated.',
  groupRemovedYouGeneral: 'You were removed from the group.',
  groupUpdated: 'Group updated',
  leave: 'Leave',
  messageRequestPending: 'Your message request is currently pending.',
  nicknameDescription: 'Choose a nickname for <b>{name}</b>. This will appear to you in your one-to-one and group conversations.',
  nicknameEnter: 'Enter nickname',
  nicknameRemove: 'Remove Nickname',
  noteToSelf: 'Note to Self',
  noteToSelfHide: 'Hide Note to Self',
  noteToSelfHideDescription: 'Are you sure you want to hide Note to Self?',
  save: 'Save',
  showNoteToSelf: 'Show Note to Self',
  showNoteToSelfDescription: 'Are you sure you want to show <b>Note to Self</b> in your conversation list?',
  adminMorePromotedToAdmin: '<b>{name}</b> and <b>{count} others</b> were promoted to Admin.',
  adminPromotedToAdmin: '<b>{name}</b> was promoted to Admin.',
  adminTwoPromotedToAdmin: '<b>{name}</b> and <b>{other_name}</b> were promoted to Admin.',
  attachmentsAutoDownloadModalDescription: 'Would you like to automatically download all files from <b>{conversation_name}</b>?',
  attachmentsAutoDownloadModalTitle: 'Auto Download',
  attachmentsClickToDownload: 'Click to download {file_type}',
  attachmentsMediaSaved: 'Media saved by {name}',
  audio: 'Audio',
  block: 'Block',
  blockBlockedDescription: 'Unblock this contact to send a message',
  blockBlockedUser: 'Blocked {name}',
  blockDescription: 'Are you sure you want to block <b>{name}</b>? Blocked users cannot send you message requests, group invites or call you.',
  blockUnblock: 'Unblock',
  blockUnblockName: 'Are you sure you want to unblock <b>{name}</b>?',
  blockUnblockedUser: 'Unblocked {name}',
  callsMissedCallFrom: 'Missed call from {name}',
  cancel: 'Cancel',
  clear: 'Clear',
  clearAll: 'Clear All',
  clearMessages: 'Clear All Messages',
  clearMessagesChatDescriptionUpdated: 'Are you sure you want to clear all messages from your conversation with <b>{name}</b> on this device?',
  clearMessagesGroupDescriptionUpdated: 'Are you sure you want to clear all messages from <b>{group_name}</b> on this device?',
  clearMessagesNoteToSelfDescriptionUpdated: 'Are you sure you want to clear all <b>Note to Self</b> messages on this device?',
  contactDelete: 'Delete Contact',
  conversationsDelete: 'Delete Conversation',
  conversationsEmpty: 'There are no messages in {conversation_name}.',
  conversationsNone: "You don't have any conversations yet",
  delete: 'Delete',
  deleteContactDescription:
    'Are you sure you want to delete <b>{name}</b> from your contacts?<br/><br/>This will delete your conversation, including all messages and attachments. Future messages from <b>{name}</b> will appear as a message request.',
  deleteConversationDescription: 'Are you sure you want to delete your conversation with <b>{name}</b>?<br/>This will permanently delete all messages and attachments.',
  deleteMessageConfirm: 'Are you sure you want to delete this message?',
  deleteMessageDeleted: 'Message deleted',
  deleteMessageDeletedGlobally: 'This message was deleted',
  deleteMessageDeletedLocally: 'This message was deleted on this device',
  deleteMessageDeviceOnly: 'Delete on this device only',
  deleteMessageDevicesAll: 'Delete on all my devices',
  deleteMessageEveryone: 'Delete for everyone',
  deleteMessageNoteToSelfWarning: 'This message cannot be deleted from all your devices',
  deleteMessageWarning: 'This message cannot be deleted for everyone',
  urlOpenDescription: 'Are you sure you want to open this URL in your browser?<br/><br/><b>{url}</b>',
  disappearingMessagesSet: '<b>{name}</b> has set messages to disappear {time} after they have been {disappearing_messages_type}.',
  disappearingMessagesSetYou: '<b>You</b> set messages to disappear {time} after they have been {disappearing_messages_type}.',
  disappearingMessagesTurnedOff: '<b>{name}</b> has turned disappearing messages off. Messages they send will no longer disappear.',
  disappearingMessagesTurnedOffGroup: '<b>{name}</b> has turned disappearing messages <b>off</b>.',
  disappearingMessagesTurnedOffYou: '<b>You</b> turned <b>off</b> disappearing messages. Messages you send will no longer disappear.',
  disappearingMessagesTurnedOffYouGroup: '<b>You</b> turned <b>off</b> disappearing messages.',
  disappearingMessagesTypeRead: 'read',
  disappearingMessagesTypeSent: 'sent',
  file: 'File',
  groupDelete: 'Delete Group',
  groupDeleteDescription: 'Are you sure you want to delete <b>{group_name}</b>?<br/><br/>This will remove all members and delete all group content.',
  groupDeleteDescriptionMember: 'Are you sure you want to delete <b>{group_name}</b>?',
  groupDeletedMemberDescription: '{group_name} has been deleted by a group admin. You will not be able to send any more messages.',
  groupDisplayPictureUpdated: 'Group display picture updated.',
  groupInviteDelete: 'Are you sure you want to delete this group invite?',
  groupInviteReinvite: '<b>{name}</b> invited you to rejoin <b>{group_name}</b>, where you are an Admin.',
  groupInviteReinviteYou: 'You were invited to rejoin <b>{group_name}</b>, where you are an Admin.',
  groupInviteYou: '<b>You</b> were invited to join the group.',
  groupInviteYouAndMoreNew: '<b>You</b> and <b>{count} others</b> were invited to join the group.',
  groupInviteYouAndOtherNew: '<b>You</b> and <b>{other_name}</b> were invited to join the group.',
  groupLeave: 'Leave Group',
  groupLeaveDescription: 'Are you sure you want to leave <b>{group_name}</b>?',
  groupMemberLeft: '<b>{name}</b> left the group.',
  groupMemberLeftMultiple: '<b>{name}</b> and <b>{count} others</b> left the group.',
  groupMemberLeftTwo: '<b>{name}</b> and <b>{other_name}</b> left the group.',
  groupMemberNew: '<b>{name}</b> was invited to join the group.',
  groupMemberNewMultiple: '<b>{name}</b> and <b>{count} others</b> were invited to join the group.',
  groupMemberNewTwo: '<b>{name}</b> and <b>{other_name}</b> were invited to join the group.',
  groupMemberYouLeft: '<b>You</b> left the group.',
  groupNameNew: 'Group name is now {group_name}.',
  groupNoMessages: 'You have no messages from <b>{group_name}</b>. Send a message to start the conversation!',
  groupPromotedYou: '<b>You</b> were promoted to Admin.',
  groupPromotedYouMultiple: '<b>You</b> and <b>{count} others</b> were promoted to Admin.',
  groupPromotedYouTwo: '<b>You</b> and <b>{other_name}</b> were promoted to Admin.',
  groupRemoved: '<b>{name}</b> was removed from the group.',
  groupRemovedMultiple: '<b>{name}</b> and <b>{count} others</b> were removed from the group.',
  groupRemovedTwo: '<b>{name}</b> and <b>{other_name}</b> were removed from the group.',
  groupRemovedYou: 'You were removed from <b>{group_name}</b>.',
  groupRemovedYouMultiple: '<b>You</b> and <b>{count} others</b> were removed from the group.',
  groupRemovedYouTwo: '<b>You</b> and <b>{other_name}</b> were removed from the group.',
  hide: 'Hide',
  media: 'Media',
  messageMarkRead: 'Mark read',
  messageMarkUnread: 'Mark unread',
  messageRequestDisabledToastAttachments: 'You cannot send attachments until your Message Request is accepted',
  messageRequestDisabledToastVoiceMessages: 'You cannot send voice messages until your Message Request is accepted',
  messageRequestGroupInvite: '<b>{name}</b> invited you to join <b>{group_name}</b>.',
  messageRequestGroupInviteDescription: 'Sending a message to this group will automatically accept the group invite.',
  messageRequestPendingDescription: 'You will be able to send voice messages and attachments once the recipient has approved this message request.',
  messageRequestYouHaveAccepted: 'You have accepted the message request from <b>{name}</b>.',
  messageRequestsAcceptDescription: 'Sending a message to this user will automatically accept their message request and reveal your Account ID.',
  messageRequestsAccepted: 'Your message request has been accepted.',
  messageRequestsClearAllExplanation: 'Are you sure you want to clear all message requests and group invites?',
  messageRequestsDelete: 'Are you sure you want to delete this message request?',
  messageRequestsNew: 'You have a new message request',
  messageRequestsNonePending: 'No pending message requests',
  messageUnsupported: "This message can't be displayed. Update Session to view it.",
  messages: 'Messages',
  nicknameSet: 'Set Nickname',
  no: 'No',
  noteToSelfEmpty: 'You have no messages in Note to Self.',
  onboardingHitThePlusButton: 'Hit the plus button to start a chat, create a group, or join an official community!',
  pin: 'Pin',
  pinUnpin: 'Unpin',
  screenshotTaken: '<b>{name}</b> took a screenshot.',
  sessionMessageRequests: 'Message Requests',
  yes: 'Yes',
} as const;

export type Token = keyof typeof EN;
export type Args = Record<string, string | number>;

const PARTS = /(<b>|<\/b>|<br\/>|\{\w+\})/g;

/** Plain text: placeholders filled in, markup removed. */
export function tStripped(token: Token, args: Args = {}): string {
  return EN[token]
    .replace(/<br\/>/g, ' ')
    .replace(/<\/?b>/g, '')
    .replace(/\{(\w+)\}/g, (_, k: string) => String(args[k] ?? `{${k}}`))
    .replace(/ {2,}/g, ' ');
}

/** Rich text: <b> is rendered bold and <br/> as a line break. Arguments are inserted as text, never as markup. */
export function t(token: Token, args: Args = {}): ComponentChildren {
  const out: Array<ComponentChildren> = [];
  let bold = false;
  let key = 0;
  for (const part of EN[token].split(PARTS)) {
    if (!part) continue;
    if (part === '<b>') bold = true;
    else if (part === '</b>') bold = false;
    else if (part === '<br/>') out.push(<br key={key++} />);
    else {
      const m = /^\{(\w+)\}$/.exec(part);
      const text = m ? String(args[m[1]] ?? part) : part;
      out.push(bold ? <strong key={key++}>{text}</strong> : text);
    }
  }
  return out;
}

/** "{name} and {other_name}" / "{name} and {count} others" variants used by group change notices. */
export function pickByCount<T extends Token>(n: number, one: T, two: T, many: T): T {
  return n <= 1 ? one : n === 2 ? two : many;
}
