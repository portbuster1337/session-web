import type { ClientHooks } from '../client/client';

let notificationsAllowed = false;

export async function requestNotificationPermission(): Promise<boolean> {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') {
    notificationsAllowed = true;
    return true;
  }
  const r = await Notification.requestPermission();
  notificationsAllowed = r === 'granted';
  return notificationsAllowed;
}

/** what a click on a notification opens */
export type OpenConversation = { accountId: string; convoId: string };

/** `several`: whether several accounts are open (notifications then say which one, unless they must not show names) */
export function clientHooks(several: () => boolean = () => false): ClientHooks {
  if ('Notification' in window && Notification.permission === 'granted') notificationsAllowed = true;
  return {
    isVisible: () => document.visibilityState === 'visible' && document.hasFocus(),
    notify: ({ title, body, convoId, account, private: anonymous }) => {
      if (!notificationsAllowed) return;
      try {
        const shown = several() && !anonymous && account.name ? `${title} · ${account.name}` : title;
        const n = new Notification(shown, { body, tag: `${account.id}:${convoId}`, silent: false });
        n.onclick = () => {
          window.focus();
          window.dispatchEvent(new CustomEvent<OpenConversation>('open-conversation', { detail: { accountId: account.id, convoId } }));
          n.close();
        };
      } catch {
        /* notifications unavailable */
      }
    },
    log: (level, msg) => {
      if (level === 'error' || level === 'warn') console.warn(`[session] ${msg}`);
    },
  };
}
