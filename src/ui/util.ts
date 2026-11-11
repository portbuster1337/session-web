import { isGroupId } from '../core/groups';

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const chars = [...parts[0]];
  if (parts.length === 1) return chars.slice(0, 2).join('').toUpperCase();
  return ([...parts[0]][0] + [...parts[parts.length - 1]][0]).toUpperCase();
}

const AVATAR_COLORS = ['#ff9b45', '#ff4f6d', '#c86df0', '#4ea7ff', '#43d39e', '#f5c242', '#57c7d4', '#ec6aa8'];

/** stable color per account (like Session's placeholder avatars) */
export function avatarColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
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

export type TextPart = { text: string; url?: string };

/** Splits text into plain parts and http(s) links (links are never fetched automatically). */
export function linkify(text: string): Array<TextPart> {
  const out: Array<TextPart> = [];
  const re = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]}]/gi;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    out.push({ text: m[0], url: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export function isGroup(id: string) {
  return isGroupId(id);
}

export function snippetFor(m: { kind: string; body?: string; attachments: Array<{ contentType: string; flags?: number }>; deleted?: boolean; deletedLocally?: boolean }): string {
  if (m.deleted) return m.deletedLocally ? 'This message was deleted on this device' : 'This message was deleted';
  if (m.body) return m.body;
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
    return false;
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
