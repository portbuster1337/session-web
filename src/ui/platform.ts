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

export function clientHooks(): ClientHooks {
  if ('Notification' in window && Notification.permission === 'granted') notificationsAllowed = true;
  return {
    isVisible: () => document.visibilityState === 'visible' && document.hasFocus(),
    notify: ({ title, body, convoId }) => {
      if (!notificationsAllowed) return;
      try {
        const n = new Notification(title, { body, tag: convoId, silent: false });
        n.onclick = () => {
          window.focus();
          window.dispatchEvent(new CustomEvent('open-conversation', { detail: convoId }));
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
