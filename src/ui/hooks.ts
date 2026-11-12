import { useEffect, useReducer, useState } from 'preact/hooks';
import type { SessionClient } from '../client/client';
import type { Attachment } from '../client/types';
import { playbackMime } from '../client/media';

/** Re-render whenever the client state changes. */
export function useClient(client: SessionClient) {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => client.subscribe(() => force(0)), [client]);
  return client.version;
}

type CacheEntry = { url: string | null; refs: number; promise: Promise<string | null>; timer?: ReturnType<typeof setTimeout> };
const cache = new Map<string, CacheEntry>();

function acquire(key: string, load: () => Promise<Uint8Array | undefined>, type: string): CacheEntry {
  let e = cache.get(key);
  if (!e) {
    const entry: CacheEntry = { url: null, refs: 0, promise: Promise.resolve(null) };
    entry.promise = load()
      .then(bytes => {
        if (!bytes) return null;
        entry.url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
        return entry.url;
      })
      .catch(() => null);
    cache.set(key, entry);
    e = entry;
  }
  if (e.timer) {
    clearTimeout(e.timer);
    e.timer = undefined;
  }
  e.refs++;
  return e;
}

function release(key: string) {
  const e = cache.get(key);
  if (!e) return;
  e.refs--;
  if (e.refs <= 0) {
    e.timer = setTimeout(() => {
      if (e.refs <= 0) {
        if (e.url) URL.revokeObjectURL(e.url);
        cache.delete(key);
      }
    }, 30000);
  }
}

/** Drop every decrypted object URL (on lock). */
export function revokeAllObjectUrls() {
  for (const e of cache.values()) if (e.url) URL.revokeObjectURL(e.url);
  cache.clear();
}

/** An object URL for decrypted bytes, shared and revoked when no longer shown (and on lock). */
export function useCachedUrl(key: string | null, load: () => Promise<Uint8Array | undefined>, type: string): string | null {
  const [url, setUrl] = useState<string | null>(() => (key ? cache.get(key)?.url ?? null : null));
  useEffect(() => {
    if (!key) {
      setUrl(null);
      return;
    }
    let alive = true;
    const e = acquire(key, load, type);
    if (e.url) setUrl(e.url);
    else void e.promise.then(u => alive && setUrl(u));
    return () => {
      alive = false;
      release(key);
    };
  }, [key]);
  return url;
}

export function useAttachmentUrl(client: SessionClient, att: Attachment | null | undefined): string | null {
  // (stored here: received and downloaded, or sent from here, also while it is still uploading)
  const ready = !!att && att.local;
  return useCachedUrl(ready ? `att:${att!.id}` : null, () => client.getAttachmentBytes(att!.id), att ? playbackMime(att.contentType) : '');
}

export function useAvatarUrl(client: SessionClient, convoId: string): string | null {
  const isMe = convoId === client.sessionId || convoId === 'me';
  const av = isMe ? client.account.avatar : client.convos.get(convoId)?.avatar;
  const ready = av?.state === 'ready';
  const key = ready ? `avatar:${isMe ? 'me' : convoId}:${av!.url}` : null;
  return useCachedUrl(key, () => client.getAvatarBytes(isMe ? 'me' : convoId), av?.contentType || 'image/webp');
}

/** Re-render whenever one of these clients changes. */
export function useClients(clients: Array<SessionClient>) {
  const [, force] = useReducer((x: number) => x + 1, 0);
  const ids = clients.map(c => c.sessionId).join(',');
  useEffect(() => {
    const offs = clients.map(c => c.subscribe(() => force(0)));
    return () => offs.forEach(off => off());
  }, [ids]);
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function useMediaQuery(q: string) {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const fn = () => setM(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [q]);
  return m;
}
