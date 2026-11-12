// Full-screen viewers: the photos and videos of a conversation, and profile pictures. What is shown
// is fitted to the screen (made smaller or larger, keeping its proportions). A double click (or
// double tap) zooms in on a photo, and dragging then moves it.
//
// Going through the photos and videos: the arrow buttons, the arrow keys (Home and End for the
// first and the last), swiping on a touch screen, or the thumbnails at the bottom, which show them
// all. Escape, the close button, a click next to the picture or swiping down closes it.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { SessionClient } from '../client/client';
import type { Attachment, Message } from '../client/types';
import { isVideo } from '../client/media';
import { markdownToPlain } from '../core/markdown';
import { Avatar, Portal, Spinner, useTopmost } from './components';
import { useAttachmentUrl, useAvatarUrl, useClient } from './hooks';
import { ChevronLeft, ChevronRight, Download, Film, Hourglass, Image, Play, RefreshCw, X, ZoomIn, ZoomOut } from './icons';
import { clampPan, fitSize, zoomAt } from './layout';

type Size = { w: number; h: number };
type Swipe = 'left' | 'right' | 'down';

/** The full-screen frame: a bar at the top, what is shown, and what goes below it. */
function ViewerFrame(props: {
  label: string;
  title: ComponentChildren;
  actions?: ComponentChildren;
  onClose: () => void;
  onKey?: (e: KeyboardEvent) => void;
  children: ComponentChildren;
  bottom?: ComponentChildren;
  testId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useTopmost(props.onClose, props.onKey);
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  return (
    <Portal>
      <div class="viewer" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={props.label} data-testid={props.testId}>
        <div class="viewer-top">
          <div class="viewer-title">{props.title}</div>
          {props.actions}
          <button class="icon-btn" aria-label="Close" title="Close (Esc)" onClick={props.onClose} data-testid="viewer-close">
            <X size={22} />
          </button>
        </div>
        {props.children}
        {props.bottom}
      </div>
    </Portal>
  );
}

/**
 * A photo or video, as large as fits in the space it has. Photos zoom in where they are double
 * clicked (or double tapped), and can then be moved by dragging.
 */
function Fitted(props: {
  url: string;
  video: boolean;
  alt: string;
  onBackground: () => void;
  onSwipe?: (dir: Swipe) => void;
  zoomRef?: { current: { toggle: () => void; zoomed: boolean } | null };
  onZoom?: (zoomed: boolean) => void;
  /** shown when it cannot be shown */
  failedHint?: ComponentChildren;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Size>({ w: 0, h: 0 });
  const [natural, setNatural] = useState<Size>({ w: 0, h: 0 });
  const [zoom, setZoom] = useState<{ scale: number; x: number; y: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const gesture = useRef<{ id: number; x: number; y: number; px: number; py: number; moved: boolean; touch: boolean; onVideo: boolean } | null>(null);
  const lastTap = useRef(0);
  /** the last press was a drag (a swipe, or moving the zoomed picture), not a click */
  const dragged = useRef(false);
  /** what the last press was made with (touch screens get double taps of their own, below) */
  const pointer = useRef('mouse');

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const shown = fitSize(natural, box);
  const setZoomed = (z: typeof zoom) => {
    setZoom(z);
    props.onZoom?.(!!z);
  };
  const toggleAt = (x: number, y: number) => {
    if (props.video || !shown.w) return;
    if (zoom) return setZoomed(null);
    const z = zoomAt(natural, shown, { x, y });
    setZoomed({ scale: z.scale, ...clampPan(z, shown, z.scale, box) });
  };
  if (props.zoomRef) props.zoomRef.current = { toggle: () => toggleAt(shown.w / 2, shown.h / 2), zoomed: !!zoom };

  // a point of the picture, from its top left as shown (not zoomed)
  const pointOn = (e: { clientX: number; clientY: number }, el: Element) => {
    const r = el.getBoundingClientRect();
    const scale = zoom?.scale ?? 1;
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };

  const media = props.video ? (
    <video
      key={props.url}
      src={props.url}
      controls
      autoPlay
      playsInline
      style={{ width: `${shown.w}px`, height: `${shown.h}px` }}
      onLoadedMetadata={e => {
        const v = e.currentTarget as HTMLVideoElement;
        setNatural({ w: v.videoWidth || 16, h: v.videoHeight || 9 });
      }}
      onError={() => setFailed(true)}
    />
  ) : (
    <img
      key={props.url}
      src={props.url}
      alt={props.alt}
      draggable={false}
      class={zoom ? 'zoomed' : ''}
      style={{
        width: `${shown.w}px`,
        height: `${shown.h}px`,
        transform: zoom ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` : undefined,
      }}
      onLoad={e => {
        const img = e.currentTarget as HTMLImageElement;
        setNatural({ w: img.naturalWidth, h: img.naturalHeight });
      }}
      onError={() => setFailed(true)}
    />
  );

  return (
    <div
      class={`viewer-stage ${zoom ? 'zoomed' : ''}`}
      ref={stage}
      data-testid="viewer-stage"
      onPointerDown={e => {
        pointer.current = e.pointerType;
        if (e.button !== 0) return;
        // (not on a video: its controls are dragged too)
        const onVideo = (e.target as HTMLElement).tagName === 'VIDEO';
        gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, px: zoom?.x ?? 0, py: zoom?.y ?? 0, moved: false, touch: e.pointerType !== 'mouse', onVideo };
        if (zoom) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const g = gesture.current;
        if (!g || g.id !== e.pointerId) return;
        const dx = e.clientX - g.x;
        const dy = e.clientY - g.y;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) g.moved = true;
        if (zoom && g.moved) setZoom({ ...zoom, ...clampPan({ x: g.px + dx, y: g.py + dy }, shown, zoom.scale, box) });
      }}
      onPointerUp={e => {
        const g = gesture.current;
        gesture.current = null;
        if (!g || g.id !== e.pointerId) return;
        dragged.current = g.moved;
        const dx = e.clientX - g.x;
        const dy = e.clientY - g.y;
        if (!zoom && g.touch && g.moved && !g.onVideo) {
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) props.onSwipe?.(dx < 0 ? 'left' : 'right');
          else if (dy > 90 && dy > Math.abs(dx) * 1.5) props.onSwipe?.('down');
          return;
        }
        if (g.moved) return;
        // a double tap zooms in, or out again (a double click does it with the mouse)
        const onMedia = !!zoom || e.target !== e.currentTarget;
        if (g.touch && onMedia && !props.video) {
          const now = Date.now();
          if (now - lastTap.current < 300) {
            const p = pointOn(e, e.target as Element);
            toggleAt(p.x, p.y);
            lastTap.current = 0;
          } else lastTap.current = now;
        }
      }}
      // next to the picture: close (on the click itself, so that it does not reach what is under the viewer)
      onClick={e => {
        if (!dragged.current && !zoom && e.target === e.currentTarget) props.onBackground();
      }}
      onPointerCancel={() => (gesture.current = null)}
      onDblClick={e => {
        if (props.video || pointer.current !== 'mouse') return;
        const img = stage.current?.querySelector('img');
        if (zoom) setZoomed(null);
        else if (img && e.target === img) {
          const p = pointOn(e, img);
          toggleAt(p.x, p.y);
        }
      }}
    >
      {failed ? (
        <div class="viewer-state">
          {props.video ? <Film size={36} /> : <Image size={36} />}
          <span>{props.video ? 'This video cannot be played in this browser' : 'This picture cannot be shown in this browser'}</span>
          {props.failedHint}
        </div>
      ) : (
        media
      )}
      {!shown.w && !failed && <Spinner />}
    </div>
  );
}

// ------------------------------------------------------------------- photos and videos of a chat

export type LightboxItem = { message: Message; attachment: Attachment };

/** the attachment as it is now (it may have finished downloading since the viewer opened) */
function current(client: SessionClient, item: LightboxItem): Attachment {
  return client.findMessageById(item.message.id)?.attachments.find(a => a.id === item.attachment.id) ?? item.attachment;
}

/** The photos and videos of a conversation, starting at `index`: every one of them can be reached. */
export function Lightbox(props: { client: SessionClient; items: Array<LightboxItem>; index: number; onClose: () => void; onSave?: (item: LightboxItem) => void }) {
  const { client, items } = props;
  useClient(client);
  const [i, setI] = useState(Math.max(0, Math.min(props.index, items.length - 1)));
  const [zoomed, setZoomed] = useState(false);
  const zoomRef = useRef<{ toggle: () => void; zoomed: boolean } | null>(null);
  const item = items[i];
  const att = item ? current(client, item) : null;
  if (!item || !att) return null;

  const go = (to: number) => {
    const next = Math.max(0, Math.min(items.length - 1, to));
    if (next !== i) {
      setI(next);
      setZoomed(false);
    }
  };
  const video = isVideo(att.contentType);
  const caption = item.message.body ? markdownToPlain(item.message.body) : '';
  return (
    <ViewerFrame
      label="Media viewer"
      testId="media-viewer"
      onClose={props.onClose}
      onKey={e => {
        const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: items.length - 1 }[e.key];
        if (to === undefined || (e.target as HTMLElement | null)?.tagName === 'VIDEO') return;
        e.preventDefault();
        go(to);
      }}
      title={
        <>
          <span class="viewer-name">{client.authorName(item.message.author)}</span>
          <span class="viewer-sub">{new Date(item.message.sentAt).toLocaleString()}</span>
        </>
      }
      actions={
        <>
          {items.length > 1 && (
            <span class="viewer-count" data-testid="viewer-count">
              {i + 1} / {items.length}
            </span>
          )}
          {!video && att.local && (
            <button class="icon-btn" aria-label={zoomed ? 'Fit to the screen' : 'Zoom in'} title={zoomed ? 'Fit to the screen' : 'Zoom in (or double click)'} onClick={() => zoomRef.current?.toggle()}>
              {zoomed ? <ZoomOut size={20} /> : <ZoomIn size={20} />}
            </button>
          )}
          {att.local && props.onSave && (
            <button class="icon-btn" aria-label="Save" title="Save" onClick={() => props.onSave!(item)}>
              <Download size={20} />
            </button>
          )}
        </>
      }
      bottom={
        (caption || items.length > 1) && (
          <div class="viewer-bottom">
            {caption && <div class="viewer-caption">{caption}</div>}
            {items.length > 1 && <Thumbnails client={client} items={items} index={i} onPick={go} />}
          </div>
        )
      }
    >
      <MediaStage
        key={att.id}
        client={client}
        item={item}
        att={att}
        zoomRef={zoomRef}
        onZoom={setZoomed}
        onClose={props.onClose}
        onSave={props.onSave}
        onSwipe={dir => (dir === 'down' ? props.onClose() : go(dir === 'left' ? i + 1 : i - 1))}
      />
      {i > 0 && !zoomed && (
        <button class="viewer-nav prev" aria-label="Previous" title="Previous (←)" onClick={() => go(i - 1)} data-testid="viewer-prev">
          <ChevronLeft size={34} />
        </button>
      )}
      {i < items.length - 1 && !zoomed && (
        <button class="viewer-nav next" aria-label="Next" title="Next (→)" onClick={() => go(i + 1)} data-testid="viewer-next">
          <ChevronRight size={34} />
        </button>
      )}
    </ViewerFrame>
  );
}

/** One photo or video of the viewer (one each, so nothing of the one before is shown). */
function MediaStage(props: {
  client: SessionClient;
  item: LightboxItem;
  att: Attachment;
  zoomRef: { current: { toggle: () => void; zoomed: boolean } | null };
  onZoom: (zoomed: boolean) => void;
  onClose: () => void;
  onSave?: (item: LightboxItem) => void;
  onSwipe: (dir: Swipe) => void;
}) {
  const { client, item, att } = props;
  const url = useAttachmentUrl(client, att);
  const video = isVideo(att.contentType);
  // one that is not here yet is fetched now that it is wanted
  useEffect(() => {
    if (!att.local && att.state === 'pending') void client.downloadAttachment(item.message.id, att.id);
  }, []);
  if (url) {
    return (
      <Fitted
        url={url}
        video={video}
        alt={att.fileName ?? (video ? 'Video' : 'Photo')}
        zoomRef={props.zoomRef}
        onZoom={props.onZoom}
        onBackground={props.onClose}
        onSwipe={props.onSwipe}
        failedHint={
          props.onSave && (
            <button class="btn primary with-icon" onClick={() => props.onSave!(item)}>
              <Download size={16} /> Save it to open it elsewhere
            </button>
          )
        }
      />
    );
  }
  return (
    <div class="viewer-stage" onClick={e => e.target === e.currentTarget && props.onClose()}>
      <div class="viewer-state">
        {att.state === 'expired' ? (
          <>
            <Hourglass size={36} />
            <span>This file has expired</span>
          </>
        ) : att.state === 'failed' && !att.local ? (
          <button class="btn primary with-icon" onClick={() => void client.downloadAttachment(item.message.id, att.id)}>
            <RefreshCw size={16} /> Download failed — try again
          </button>
        ) : (
          <>
            <Spinner />
            <span>{att.state === 'downloading' ? 'Downloading…' : 'Loading…'}</span>
          </>
        )}
      </div>
    </div>
  );
}

/** All the photos and videos, small: the current one marked, any one shown with a click. */
function Thumbnails(props: { client: SessionClient; items: Array<LightboxItem>; index: number; onPick: (i: number) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>('[aria-current="true"]');
    el?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [props.index]);
  return (
    <div class="viewer-thumbs" ref={strip} role="list" aria-label="All photos and videos" data-testid="viewer-thumbs">
      {props.items.map((it, k) => (
        <Thumbnail key={it.attachment.id} client={props.client} item={it} n={k + 1} current={k === props.index} strip={strip} onPick={() => props.onPick(k)} />
      ))}
    </div>
  );
}

/** One thumbnail; its picture is only decrypted once it scrolls into view. */
function Thumbnail(props: { client: SessionClient; item: LightboxItem; n: number; current: boolean; strip: { current: HTMLDivElement | null }; onPick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(entries => entries.some(x => x.isIntersecting) && setSeen(true), { root: props.strip.current, rootMargin: '0px 240px' });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  const att = current(props.client, props.item);
  const video = isVideo(att.contentType);
  const url = useAttachmentUrl(props.client, seen ? att : null);
  return (
    <button
      ref={ref}
      role="listitem"
      class={`viewer-thumb ${props.current ? 'current' : ''}`}
      aria-label={`${video ? 'Video' : 'Photo'} ${props.n}`}
      aria-current={props.current ? 'true' : undefined}
      onClick={props.onPick}
    >
      {url ? video ? <video src={url} muted preload="metadata" playsInline /> : <img src={url} alt="" draggable={false} /> : video ? <Film size={18} /> : <Image size={18} />}
      {video && url && (
        <span class="viewer-thumb-play" aria-hidden="true">
          <Play size={14} />
        </span>
      )}
    </button>
  );
}

// ------------------------------------------------------------------------------ profile pictures

/** A profile picture, as large as fits on the screen. */
export function PictureViewer(props: { url: string; name: string; onClose: () => void }) {
  const zoomRef = useRef<{ toggle: () => void; zoomed: boolean } | null>(null);
  const [zoomed, setZoomed] = useState(false);
  return (
    <ViewerFrame
      label="Profile picture"
      testId="picture-viewer"
      onClose={props.onClose}
      title={<span class="viewer-name">{props.name}</span>}
      actions={
        <button class="icon-btn" aria-label={zoomed ? 'Fit to the screen' : 'Zoom in'} title={zoomed ? 'Fit to the screen' : 'Zoom in (or double click)'} onClick={() => zoomRef.current?.toggle()}>
          {zoomed ? <ZoomOut size={20} /> : <ZoomIn size={20} />}
        </button>
      }
    >
      <Fitted url={props.url} video={false} alt={`Profile picture of ${props.name}`} zoomRef={zoomRef} onZoom={setZoomed} onBackground={props.onClose} onSwipe={d => d === 'down' && props.onClose()} />
    </ViewerFrame>
  );
}

/** An avatar that, when it has a picture, shows it full screen when clicked. */
export function ViewableAvatar(props: { client: SessionClient; id: string; size?: number; name?: string }) {
  const { client, id } = props;
  const url = useAvatarUrl(client, id);
  const [open, setOpen] = useState(false);
  const name = props.name ?? (id === client.sessionId ? client.account.displayName : client.displayName(id));
  const avatar = <Avatar client={client} id={id} size={props.size} name={props.name} />;
  if (!url) return avatar;
  return (
    <>
      <button
        type="button"
        class="avatar-view"
        aria-label={`Profile picture of ${name}`}
        title="View profile picture"
        data-testid="view-avatar"
        onClick={e => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        {avatar}
      </button>
      {open && <PictureViewer url={url} name={name} onClose={() => setOpen(false)} />}
    </>
  );
}
