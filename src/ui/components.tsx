import { Fragment, render, type ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import qrcode from 'qrcode-generator';
import type { SessionClient } from '../client/client';
import { useAvatarUrl } from './hooks';
import { avatarColor, getInitials } from './util';
import { shortenId } from '../client/client';
import { ChevronDown, ChevronRight, StickyNote, X } from './icons';

export function Avatar(props: { client: SessionClient; id: string; size?: number; name?: string; badge?: ComponentChildren }) {
  const { client, id } = props;
  const size = props.size ?? 44;
  const url = useAvatarUrl(client, id);
  const name = props.name ?? (id === client.sessionId ? client.account.displayName : client.displayName(id));
  const isNts = id === client.sessionId && props.name === 'Note to Self';
  // session-desktop: without a name, the placeholder is made from the Account ID
  const label = getInitials(name && name !== shortenId(id) ? name : id);
  const fontSize = Math.round(size * ((label?.length ?? 0) > 1 ? 0.4 : 0.5));
  return (
    <div class="avatar" style={{ width: `${size}px`, height: `${size}px`, fontSize: `${fontSize}px` }} aria-hidden="true">
      {url ? (
        <img src={url} alt="" draggable={false} />
      ) : (
        <span class="avatar-fallback" style={{ background: isNts ? 'var(--accent)' : avatarColor(id) }}>
          {isNts ? <StickyNote size={Math.round(size * 0.5)} /> : label}
        </span>
      )}
      {props.badge}
    </div>
  );
}

/**
 * Renders its children at the end of <body>, so overlays (menus, dialogs) are never clipped or
 * covered by the conversation layout and do not inherit styles or events from where they open.
 */
export function Portal(props: { children: ComponentChildren }) {
  const host = useMemo(() => document.createElement('div'), []);
  useLayoutEffect(() => {
    document.body.appendChild(host);
    return () => {
      render(null, host);
      host.remove();
    };
  }, []);
  useLayoutEffect(() => {
    render(<>{props.children}</>, host);
  });
  return null;
}

// only the top-most modal reacts to Escape
const modalStack: Array<number> = [];
let modalSeq = 0;

/**
 * Escape closes this (a dialog or a full-screen viewer) when it is the top-most one. `onKey` gets
 * the other keys while it is. (A layout effect: it works as soon as it is shown.)
 */
export function useTopmost(onClose: () => void, onKey?: (e: KeyboardEvent) => void) {
  const handlers = useRef({ onClose, onKey });
  handlers.current = { onClose, onKey };
  useLayoutEffect(() => {
    const id = ++modalSeq;
    modalStack.push(id);
    const key = (e: KeyboardEvent) => {
      if (modalStack[modalStack.length - 1] !== id) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        handlers.current.onClose();
      } else handlers.current.onKey?.(e);
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      const i = modalStack.indexOf(id);
      if (i >= 0) modalStack.splice(i, 1);
    };
  }, []);
}

export function Modal(props: { title?: string; onClose: () => void; children: ComponentChildren; wide?: boolean; class?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useTopmost(props.onClose);
  useLayoutEffect(() => {
    ref.current?.querySelector<HTMLElement>('input, textarea, button.btn, button')?.focus();
  }, []);
  return (
    <Portal>
      <div class="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && props.onClose()}>
        <div class={`modal ${props.wide ? 'wide' : ''} ${props.class ?? ''}`} ref={ref} role="dialog" aria-modal="true" aria-label={props.title}>
          {props.title && (
            <div class="modal-header">
              <h2>{props.title}</h2>
              <button class="icon-btn" aria-label="Close" onClick={props.onClose}>
                <X size={20} />
              </button>
            </div>
          )}
          <div class="modal-body">{props.children}</div>
        </div>
      </div>
    </Portal>
  );
}

export function Toggle(props: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label class={`toggle-row ${props.disabled ? 'disabled' : ''}`}>
      <span class="toggle-text">
        <span>{props.label}</span>
        {props.hint && <small>{props.hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={props.checked} disabled={props.disabled} onChange={e => props.onChange((e.target as HTMLInputElement).checked)} />
      <span class="toggle" aria-hidden="true" />
    </label>
  );
}

export function Spinner(props: { small?: boolean }) {
  return <span class={`spinner ${props.small ? 'small' : ''}`} role="status" aria-label="Loading" />;
}

export function QrCode(props: { value: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const qr = qrcode(0, 'M');
    qr.addData(props.value);
    qr.make();
    const n = qr.getModuleCount();
    const size = props.size ?? 220;
    const quiet = 2;
    const scale = Math.floor(size / (n + quiet * 2));
    const canvas = ref.current!;
    canvas.width = canvas.height = scale * (n + quiet * 2);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
  }, [props.value]);
  return <canvas ref={ref} class="qr" aria-label="QR code" />;
}

type Toast = { id: number; text: string; kind: 'info' | 'error' };
let pushToast: ((t: Omit<Toast, 'id'>) => void) | null = null;

export function toast(text: string, kind: 'info' | 'error' = 'info') {
  pushToast?.({ text, kind });
}

export function Toasts() {
  const [items, setItems] = useState<Array<Toast>>([]);
  useEffect(() => {
    let n = 0;
    pushToast = t => {
      const id = ++n;
      setItems(list => [...list.slice(-3), { ...t, id }]);
      setTimeout(() => setItems(list => list.filter(x => x.id !== id)), t.kind === 'error' ? 6000 : 3000);
    };
    return () => {
      pushToast = null;
    };
  }, []);
  return (
    <div class="toasts" role="status" aria-live="polite">
      {items.map(t => (
        <div key={t.id} class={`toast ${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function Confirm(props: {
  title: string;
  text: ComponentChildren;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title={props.title} onClose={props.onClose}>
      <p class="muted confirm-text">{props.text}</p>
      <div class="row-end">
        <button class="btn ghost" onClick={props.onClose} data-testid="confirm-cancel">
          {props.cancel ?? 'Cancel'}
        </button>
        <button
          class={`btn ${props.danger ? 'danger' : 'primary'}`}
          data-testid="confirm-ok"
          onClick={() => {
            props.onClose();
            props.onConfirm();
          }}
        >
          {props.confirm}
        </button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------------------- dialog host

type DialogRender = (close: () => void) => ComponentChildren;
let setDialog: ((r: DialogRender | null) => void) | null = null;

/** Shows a dialog above everything (one at a time), e.g. confirmations triggered from menus. */
export function showDialog(render: DialogRender) {
  setDialog?.(render);
}

export function confirmDialog(opts: { title: string; text: ComponentChildren; confirm: string; cancel?: string; danger?: boolean; onConfirm: () => void }) {
  showDialog(close => <Confirm {...opts} onClose={close} />);
}

export function DialogHost() {
  const [render, setRender] = useState<DialogRender | null>(null);
  useEffect(() => {
    setDialog = r => setRender(() => r);
    return () => {
      setDialog = null;
    };
  }, []);
  return render ? <>{render(() => setRender(null))}</> : null;
}

// ------------------------------------------------------------------------------ context menu

export type MenuItem = {
  key: string;
  label: string;
  icon?: (props: { size?: number }) => ComponentChildren;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
  /** a submenu (session-desktop SubMenuItem): opened in place */
  children?: Array<MenuItem>;
};

export type Anchor = { left: number; top: number; right: number; bottom: number };

export function anchorOf(el: Element): Anchor {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

/**
 * A floating layer above everything, kept inside the window: at a point (x, y), or next to an
 * anchor element (above it when there is room, else below). It closes on an outside click, Escape,
 * user scrolling outside of it, resizing or leaving the window.
 */
export function Popover(props: {
  x?: number;
  y?: number;
  anchor?: Anchor;
  onClose: () => void;
  children: ComponentChildren;
  class?: string;
  role?: 'menu' | 'dialog';
  testId?: string;
  /** what gets the focus when it opens (default: the first button) */
  focus?: string;
  label?: string;
  /** next to the anchor: above or below it (default), or on its right */
  placement?: 'auto' | 'right';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const close = useRef(props.onClose);
  close.current = props.onClose;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let x = props.x ?? 0;
    let y = props.y ?? 0;
    if (props.anchor && props.placement === 'right') {
      x = props.anchor.right + 8;
      y = props.anchor.top;
    } else if (props.anchor) {
      const a = props.anchor;
      x = a.left;
      y = a.top - r.height - 6;
      if (y < 4) y = a.bottom + 6;
    }
    setPos({ x: Math.max(4, Math.min(x, window.innerWidth - r.width - 8)), y: Math.max(4, Math.min(y, window.innerHeight - r.height - 8)) });
  }, [props.x, props.y, props.anchor]);
  // the focus goes in once it is placed (hidden until then, it could not take it)
  const focused = useRef(false);
  useLayoutEffect(() => {
    if (!pos || focused.current) return;
    focused.current = true;
    ref.current?.querySelector<HTMLElement>(props.focus ?? 'button')?.focus({ preventScroll: true });
  }, [pos]);
  useEffect(() => {
    const inside = (e: Event) => !!ref.current && e.target instanceof Node && ref.current.contains(e.target);
    const outside = (e: Event) => !inside(e) && close.current();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close.current();
      }
    };
    const dismiss = () => close.current();
    // only the user scrolling closes it (not the list following a newly arrived message)
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('wheel', outside, { capture: true, passive: true });
    document.addEventListener('touchmove', outside, { capture: true, passive: true });
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', dismiss);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('mousedown', outside, true);
      document.removeEventListener('wheel', outside, true);
      document.removeEventListener('touchmove', outside, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', dismiss);
      window.removeEventListener('resize', dismiss);
    };
  }, []);
  return (
    <Portal>
      <div
        class={`popover ${props.class ?? ''}`}
        ref={ref}
        role={props.role}
        aria-label={props.label}
        data-testid={props.testId}
        style={pos ? { left: `${pos.x}px`, top: `${pos.y}px` } : { left: '0px', top: '0px', visibility: 'hidden' }}
      >
        {props.children}
      </div>
    </Portal>
  );
}

export function ContextMenu(props: { x?: number; y?: number; anchor?: Anchor; items: Array<MenuItem>; onClose: () => void; header?: ComponentChildren }) {
  const [open, setOpen] = useState<string | null>(null);
  const item = (i: MenuItem, sub = false) => {
    const Icon = i.icon;
    return (
      <button
        key={i.key}
        role="menuitem"
        class={`${i.danger ? 'danger' : ''} ${sub ? 'submenu-item' : ''} ${i.children ? 'has-submenu' : ''}`}
        data-testid={`menu-${i.key}`}
        disabled={i.disabled}
        aria-haspopup={i.children ? 'menu' : undefined}
        aria-expanded={i.children ? open === i.key : undefined}
        onClick={() => {
          if (i.children) return setOpen(open === i.key ? null : i.key);
          props.onClose();
          i.onSelect();
        }}
      >
        {Icon && <Icon size={16} />} {i.label}
        {i.children && <span class="submenu-chevron">{open === i.key ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</span>}
      </button>
    );
  };
  return (
    <Popover x={props.x} y={props.y} anchor={props.anchor} onClose={props.onClose} class="context-menu" role="menu" testId="context-menu">
      {props.header}
      {props.items.map(i => (
        <Fragment key={i.key}>
          {item(i)}
          {i.children && open === i.key && (
            <div class="submenu" role="menu" aria-label={i.label}>
              {i.children.map(c => item(c, true))}
            </div>
          )}
        </Fragment>
      ))}
    </Popover>
  );
}

/** Password strength hint (length + character classes; no network, no dictionary leaks). */
export function passwordStrength(pw: string): { score: number; label: string } {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (pw.length >= 16) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (pw.split(' ').filter(w => w.length >= 3).length >= 4) score += 2;
  const label = score <= 2 ? 'Weak' : score <= 4 ? 'Fair' : score <= 5 ? 'Good' : 'Strong';
  return { score: Math.min(score, 7), label };
}
