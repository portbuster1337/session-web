import { useEffect, useMemo, useState } from 'preact/hooks';
import { generateMnemonic, mnDecode, seedFromMnemonic, MNEMONIC_WORDS } from '../core/mnemonic';
import { identityFromSeed } from '../core/keys';
import { WrongPasswordError } from '../core/vault';
import type { SessionClient } from '../client/client';
import { Modal, Spinner, passwordStrength, Confirm } from './components';
import { RelaySettings, choosePendingRelays, pendingRelayChoice, relaySummary, type RelayChoice } from './relays';
import { session } from './session';
import { copyText } from './util';

type Props = { onReady: (c: SessionClient) => void };

const yieldToUi = () => new Promise(r => setTimeout(r, 30));

function Brand() {
  return (
    <div class="brand">
      <img src="./favicon.svg" alt="" width={56} height={56} />
      <h1>Session Web</h1>
    </div>
  );
}

/** `adding`: another account for this browser, from the lock screen, with its own app password */
export function Welcome(props: Props & { adding?: boolean; onCancel?: () => void }) {
  const [mode, setMode] = useState<'start' | 'create' | 'restore'>('start');
  const settings = () => (pendingRelayChoice ? { ...pendingRelayChoice } : undefined);
  if (mode !== 'start') {
    return (
      <div class="onboarding">
        <div class="card">
          <Brand />
          {mode === 'create' ? (
            <CreateAccountForm
              adding={!!props.adding}
              onBack={() => setMode('start')}
              onSubmit={async v => props.onReady(await session.addNew({ ...v, restoring: false, settings: settings() }))}
            />
          ) : (
            <SignInForm adding={!!props.adding} onBack={() => setMode('start')} onSubmit={async v => props.onReady(await session.addNew({ ...v, restoring: true, settings: settings() }))} />
          )}
        </div>
      </div>
    );
  }
  if (props.adding) {
    return (
      <div class="onboarding">
        <div class="card">
          <Brand />
          <h2>Add an account</h2>
          <p class="muted">
            Create a new account or sign in to one you already have. It gets its own app password: unlocking Session Web with that password opens this
            account.
          </p>
          <div class="stack">
            <button class="btn primary big" onClick={() => setMode('create')}>
              Create account
            </button>
            <button class="btn outline big" onClick={() => setMode('restore')}>
              I have an account
            </button>
            <button class="btn ghost" onClick={props.onCancel} data-testid="add-account-cancel">
              Back
            </button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div class="onboarding">
      <div class="card">
        <Brand />
        <p class="lead">Private messaging, end-to-end encrypted and onion-routed — now in your browser.</p>
        <ul class="feature-list">
          <li>No phone number or email. Your Account ID is your identity.</li>
          <li>Messages and files are encrypted in your browser before they leave it.</li>
          <li>Every request travels through 3 onion hops: no one sees both who you are and who you talk to.</li>
          <li>Everything stored on this device is encrypted with your app password.</li>
        </ul>
        <ConnectionChoice />
        <p class="muted small connection-choice">
          <a href="https://portbuster.codeberg.page/session-web/about/" target="_blank" rel="noopener noreferrer">
            About Session Web
          </a>{' '}
          · free software,{' '}
          <a href="https://codeberg.org/portbuster/session-web" target="_blank" rel="noopener noreferrer">
            source code
          </a>
        </p>
        <div class="stack">
          <button class="btn primary big" onClick={() => setMode('create')}>
            Create account
          </button>
          <button class="btn outline big" onClick={() => setMode('restore')}>
            I have an account
          </button>
        </div>
      </div>
    </div>
  );
}

/** Which relay a new account connects through, chosen before it first connects. */
function ConnectionChoice() {
  const [choice, setChoice] = useState<RelayChoice>(() => pendingRelayChoice ?? { relayMode: 'auto', customRelays: [] });
  const [open, setOpen] = useState(false);
  return (
    <p class="muted small connection-choice">
      Connects through: {relaySummary(choice)}.{' '}
      <button type="button" class="link-btn inline" onClick={() => setOpen(true)} data-testid="choose-relay">
        Change
      </button>
      {open && (
        <Modal title="Connection" onClose={() => setOpen(false)}>
          <p class="muted small">
            Browsers cannot connect to Session's service nodes directly, so a relay passes the encrypted connections on. It sees your IP address and which
            nodes you connect to, but cannot read anything: the connections are encrypted in this browser, and inside them Session's onion encryption.
          </p>
          <RelaySettings
            value={choice}
            onChange={c => {
              setChoice(c);
              choosePendingRelays(c);
            }}
          />
          <div class="row-end">
            <button class="btn primary" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </Modal>
      )}
    </p>
  );
}

// ------------------------------------------------------- the forms (here and in "Add Account")

/** The app password of a new account, twice. */
function NewPassword(props: { pw: string; pw2: string; onPw: (v: string) => void; onPw2: (v: string) => void; adding: boolean }) {
  const strength = passwordStrength(props.pw);
  return (
    <div class="form-part">
      <h3>App password</h3>
      <p class="muted small">
        Everything Session Web keeps in this browser — your keys, messages, contacts and media — is encrypted with a key derived from this password (Argon2id).
        You need it to open this account. It cannot be recovered: if you forget it, sign in again with your recovery password.
        {props.adding && ' Each account in this browser has its own app password: choose one that you do not use for another account here.'}
      </p>
      <input
        class="input"
        type="password"
        autoComplete="new-password"
        placeholder="App password (min. 8 characters)"
        value={props.pw}
        onInput={e => props.onPw((e.target as HTMLInputElement).value)}
        data-testid="password"
      />
      <div class="strength">
        <div class={`bar s${strength.score}`} />
        {props.pw && <span class="muted small">{strength.label}</span>}
      </div>
      <input
        class="input"
        type="password"
        autoComplete="new-password"
        placeholder="Confirm app password"
        value={props.pw2}
        onInput={e => props.onPw2((e.target as HTMLInputElement).value)}
        data-testid="password2"
      />
      {props.pw2 && props.pw !== props.pw2 && <div class="error-text">Passwords do not match</div>}
    </div>
  );
}

const passwordOk = (pw: string, pw2: string) => pw.length >= 8 && pw === pw2;

function SubmitRow(props: { busy: boolean; disabled: boolean; label: string; busyLabel?: string; onBack?: () => void }) {
  return (
    <div class={props.onBack ? 'row-between' : 'row-end'}>
      {props.onBack && (
        <button type="button" class="btn ghost" disabled={props.busy} onClick={props.onBack}>
          Back
        </button>
      )}
      <button class="btn primary" disabled={props.disabled || props.busy}>
        {props.busy ? (
          <>
            <Spinner small /> {props.busyLabel ?? 'Encrypting…'}
          </>
        ) : (
          props.label
        )}
      </button>
    </div>
  );
}

/** Runs `fn` for a form: busy while it runs, its error shown. */
function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    await yieldToUi();
    try {
      await fn();
    } catch (err) {
      setError(err instanceof WrongPasswordError ? 'Incorrect password' : (err as Error).message);
      setBusy(false);
      return;
    }
    setBusy(false);
  };
  return { busy, error, run };
}

/** A new account: its name, its recovery password (to write down) and its app password, on one screen. */
export function CreateAccountForm(props: { adding: boolean; onBack?: () => void; onSubmit: (v: { name: string; mnemonic: string; password: string }) => Promise<void> }) {
  const mnemonic = useMemo(() => generateMnemonic(), []);
  const [name, setName] = useState('');
  const [saved, setSaved] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const { busy, error, run } = useSubmit();
  const ok = !!name.trim() && saved && passwordOk(pw, pw2);
  return (
    <form
      class="account-form"
      data-testid="create-account-form"
      onSubmit={e => {
        e.preventDefault();
        if (ok) void run(() => props.onSubmit({ name: name.trim(), mnemonic, password: pw }));
      }}
    >
      <div class="form-part">
        <h3>Display name</h3>
        <p class="muted small">This is what people see when you message them. You can change it any time.</p>
        <input class="input" maxLength={100} placeholder="Enter a display name" value={name} onInput={e => setName((e.target as HTMLInputElement).value)} autoFocus />
      </div>
      <div class="form-part">
        <h3>Your recovery password</h3>
        <p class="muted small">
          These 13 words are the only way to sign in to your account on a new device. Write them down and keep them somewhere safe and private. Anyone with
          them can read your messages.
        </p>
        <ol class="mnemonic-grid" data-testid="mnemonic">
          {mnemonic.split(' ').map((w, i) => (
            <li key={i}>
              <span class="idx">{i + 1}</span>
              {w}
            </li>
          ))}
        </ol>
        <button type="button" class="btn ghost small" onClick={() => void copyText(mnemonic)}>
          Copy to clipboard
        </button>
        <label class="check">
          <input type="checkbox" checked={saved} onChange={e => setSaved((e.target as HTMLInputElement).checked)} />I have saved my recovery password
        </label>
      </div>
      <NewPassword pw={pw} pw2={pw2} onPw={setPw} onPw2={setPw2} adding={props.adding} />
      {error && <div class="error-text">{error}</div>}
      <SubmitRow busy={busy} disabled={!ok} label="Create account" onBack={props.onBack} />
    </form>
  );
}

/** Signing in to an account: its recovery password and an app password for it here, on one screen. */
export function SignInForm(props: { adding: boolean; onBack?: () => void; onSubmit: (v: { mnemonic: string; password: string }) => Promise<void> }) {
  const [text, setText] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const { busy, error, run } = useSubmit();
  const normalized = text.trim().toLowerCase().split(/\s+/).filter(Boolean).join(' ');
  const count = normalized ? normalized.split(' ').length : 0;
  const preview = useMemo(() => {
    try {
      if (count !== 13) return null;
      mnDecode(normalized);
      return identityFromSeed(seedFromMnemonic(normalized)).sessionId;
    } catch {
      return null;
    }
  }, [normalized]);
  const unknown = normalized
    .split(' ')
    .filter(Boolean)
    .filter(w => !MNEMONIC_WORDS.some(x => x.slice(0, 3) === w.slice(0, 3)));
  const ok = count === 13 && passwordOk(pw, pw2);
  return (
    <form
      class="account-form"
      data-testid="sign-in-form"
      onSubmit={e => {
        e.preventDefault();
        if (!ok) return;
        void run(async () => {
          mnDecode(normalized);
          await props.onSubmit({ mnemonic: normalized, password: pw });
        });
      }}
    >
      <div class="form-part">
        <h3>Recovery password</h3>
        <p class="muted small">Enter the 13 words of your Session recovery password (from the Session app: Settings → Recovery password).</p>
        <textarea
          class="input mono"
          rows={3}
          spellcheck={false}
          autoComplete="off"
          autoCapitalize="off"
          placeholder="word1 word2 word3 …"
          value={text}
          onInput={e => setText((e.target as HTMLTextAreaElement).value)}
          data-testid="recovery-input"
          autoFocus
        />
        <div class="muted small">
          {count}/13 words
          {unknown.length > 0 && <span class="error-text"> · not in the word list: {unknown.slice(0, 3).join(', ')}</span>}
        </div>
        {preview && (
          <div class="info-box">
            Account ID: <span class="mono break">{preview}</span>
          </div>
        )}
      </div>
      <NewPassword pw={pw} pw2={pw2} onPw={setPw} onPw2={setPw2} adding={props.adding} />
      {error && <div class="error-text">{error}</div>}
      <SubmitRow busy={busy} disabled={!ok} label="Sign in" onBack={props.onBack} />
    </form>
  );
}

/** An account that is in this browser already, opened with its app password. */
export function OpenAccountForm(props: { onSubmit: (password: string) => Promise<void> }) {
  const [pw, setPw] = useState('');
  const { busy, error, run } = useSubmit();
  return (
    <form
      class="account-form"
      data-testid="open-account-form"
      onSubmit={e => {
        e.preventDefault();
        if (pw) void run(() => props.onSubmit(pw));
      }}
    >
      <div class="form-part">
        <p class="muted small">Enter the app password of an account that is in this browser already.</p>
        <input class="input" type="password" autoComplete="current-password" placeholder="App password" value={pw} onInput={e => setPw((e.target as HTMLInputElement).value)} autoFocus data-testid="open-account-password" />
      </div>
      {error && <div class="error-text">{error}</div>}
      <SubmitRow busy={busy} disabled={!pw} label="Open" busyLabel="Unlocking…" />
    </form>
  );
}

export function Unlock(props: Props & { onReset: () => void; onAddAccount: () => void }) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  useEffect(() => {
    document.title = 'Session Web — locked';
  }, []);
  return (
    <div class="onboarding">
      <div class="card narrow">
        <Brand />
        <h2>Unlock Session Web</h2>
        <p class="muted">Enter your app password to decrypt your account on this device.</p>
        <form
          onSubmit={async e => {
            e.preventDefault();
            if (!pw || busy) return;
            setBusy(true);
            setError(null);
            await yieldToUi();
            try {
              // the account this password belongs to
              const client = await session.open(pw);
              setPw('');
              props.onReady(client);
            } catch (err) {
              setError(err instanceof WrongPasswordError ? 'Incorrect password' : (err as Error).message);
              setBusy(false);
            }
          }}
        >
          <input class="input" type="password" autoComplete="current-password" placeholder="App password" value={pw} onInput={e => setPw((e.target as HTMLInputElement).value)} autoFocus data-testid="unlock-password" />
          {error && <div class="error-text">{error}</div>}
          <button class="btn primary big" disabled={!pw || busy}>
            {busy ? (
              <>
                <Spinner small /> Unlocking…
              </>
            ) : (
              'Unlock'
            )}
          </button>
        </form>
        <div class="unlock-links">
          <button class="link-btn" onClick={props.onAddAccount} data-testid="add-account">
            Add account
          </button>
          <button class="link-btn" onClick={() => setConfirmReset(true)}>
            Forgot your password?
          </button>
        </div>
      </div>
      {confirmReset && (
        <Confirm
          title="Remove everything from this browser?"
          text="This permanently deletes all encrypted data that Session Web stores in this browser, for every account in it. The accounts themselves are not deleted: sign in again with a recovery password and your recent messages are restored from the network. To sign in to one account again without removing anything, use Add account instead."
          confirm="Remove from this browser"
          danger
          onConfirm={props.onReset}
          onClose={() => setConfirmReset(false)}
        />
      )}
    </div>
  );
}
