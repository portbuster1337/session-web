import { isGroupId } from '../core/groups';
import { markdownToPlain } from '../core/markdown';
import { toHex, utf8 } from '../core/bytes';
import { sodium } from '../core/sodium';

/** session-desktop util/getInitials.ts */
export function getInitials(name?: string): string | undefined {
  if (!name || !name.length) return undefined;
  const upperAndShorten = (str: string) => str.toLocaleUpperCase().slice(0, 2);
  // an Account ID: its third character
  if (name.length > 2 && name.startsWith('05')) return upperAndShorten(name[2]);
  if (name.split(/[-\s]/).length === 1) {
    if (name.length > 1) {
      const alphaNum = name.match(/[\p{L}\p{N}]+/u);
      if (alphaNum) return upperAndShorten(alphaNum[0].slice(0, 2));
    }
    return upperAndShorten(name[0]);
  }
  return upperAndShorten(
    name
      .split(/[-\s]/)
      .slice(0, 2)
      .map(n => n.match(/^[\p{L}\p{N}]/u)?.[0] ?? '')
      .join('')
  );
}

/** session-desktop COLORS.PRIMARY, in order */
const PLACEHOLDER_COLORS = ['#31F196', '#57C9FA', '#FAD657', '#FF95EF', '#C993FF', '#FCB159', '#FF9C8E'];
const colorCache = new Map<string, string>();

/** session-desktop AvatarPlaceHolder: the color comes from sha512 of the Account ID */
export function avatarColor(id: string): string {
  let c = colorCache.get(id);
  if (!c) {
    const sha = toHex(sodium().crypto_hash_sha512(utf8(id)));
    const hash = parseInt(sha.substring(0, 12), 16) || 0;
    c = hash ? PLACEHOLDER_COLORS[hash % PLACEHOLDER_COLORS.length] : PLACEHOLDER_COLORS[0];
    colorCache.set(id, c);
  }
  return c;
}

export function shortId(id: string) {
  return `${id.slice(0, 4)}…${id.slice(-4)}`;
}

export function formatTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const diff = (now.getTime() - ts) / 86400000;
  if (diff < 6) return d.toLocaleDateString([], { weekday: 'short' });
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

export function formatDay(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const y = new Date(now.getTime() - 86400000);
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

export function formatClock(ts: number) {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function formatRemaining(ms: number): string {
  if (ms <= 0) return '0s';
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.ceil(s / 60)}m`;
  if (s < 86400) return `${Math.ceil(s / 3600)}h`;
  if (s < 604800) return `${Math.ceil(s / 86400)}d`;
  return `${Math.ceil(s / 604800)}w`;
}

/** Splits text into plain parts and http(s) links (links are never fetched automatically). */
export function isGroup(id: string) {
  return isGroupId(id);
}

export function snippetFor(m: { kind: string; body?: string; attachments: Array<{ contentType: string; flags?: number }>; deleted?: boolean; deletedLocally?: boolean }): string {
  if (m.deleted) return m.deletedLocally ? 'This message was deleted on this device' : 'This message was deleted';
  if (m.body) return markdownToPlain(m.body);
  const a = m.attachments[0];
  if (a) {
    if (a.flags === 1) return 'Voice message';
    if (a.contentType.startsWith('image/')) return 'Photo';
    if (a.contentType.startsWith('video/')) return 'Video';
    if (a.contentType.startsWith('audio/')) return 'Audio';
    return 'File';
  }
  switch (m.kind) {
    case 'expiration-update':
      return 'Disappearing messages updated';
    case 'call':
      return 'Missed call';
    case 'group-invite':
      return 'Group invitation';
    case 'community-invite':
      return 'Community invitation';
    case 'group-update':
      return 'Group updated';
    case 'group-kicked':
      return 'You were removed from the group';
    case 'request-accepted':
      return 'Message request accepted';
    default:
      return '';
  }
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // (no Clipboard API, e.g. when the page is not served over https: the older way)
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    const focused = document.activeElement as HTMLElement | null;
    document.body.append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    focused?.focus?.();
    return ok;
  }
}

export function downloadBlob(data: Uint8Array, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function extensionFor(ct: string) {
  const map: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'video/mp4': 'mp4',
    'video/quicktime': 'mov',
    'video/webm': 'webm',
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/aac': 'aac',
    'audio/ogg': 'ogg',
    'audio/webm': 'webm',
    'application/pdf': 'pdf',
  };
  return map[ct.split(';')[0]] ?? 'bin';
}
