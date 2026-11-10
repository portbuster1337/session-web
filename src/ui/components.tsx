import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import qrcode from 'qrcode-generator';
import type { SessionClient } from '../client/client';
import { useAvatarUrl } from './hooks';
import { avatarColor, initials } from './util';
import { StickyNote, X } from './icons';

export function Avatar(props: { client: SessionClient; id: string; size?: number; name?: string; badge?: ComponentChildren }) {
  const { client, id } = props;
  const size = props.size ?? 44;
  const url = useAvatarUrl(client, id);
  const name = props.name ?? (id === client.sessionId ? client.account.displayName || 'You' : client.displayName(id));
  const isNts = id === client.sessionId && props.name === 'Note to Self';
  return (
    <div class="avatar" style={{ width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.38)}px` }} aria-hidden="true">
      {url ? (
        <img src={url} alt="" draggable={false} />
      ) : (
        <span class="avatar-fallback" style={{ background: isNts ? '#00f782' : avatarColor(id) }}>
          {isNts ? <StickyNote size={Math.round(size * 0.5)} /> : initials(name)}
        </span>
      )}
      {props.badge}
    </div>
  );
}

export function Modal(props: { title?: string; onClose: () => void; children: ComponentChildren; wide?: boolean; class?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    document.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('input, textarea, button')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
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

export function Confirm(props: { title: string; text: string; confirm: string; danger?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal title={props.title} onClose={props.onClose}>
      <p class="muted">{props.text}</p>
      <div class="row-end">
        <button class="btn ghost" onClick={props.onClose}>
          Cancel
        </button>
        <button
          class={`btn ${props.danger ? 'danger' : 'primary'}`}
          onClick={() => {
            props.onConfirm();
            props.onClose();
          }}
        >
          {props.confirm}
        </button>
      </div>
    </Modal>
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
