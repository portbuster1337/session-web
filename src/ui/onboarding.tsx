import { useEffect, useMemo, useState } from 'preact/hooks';
import { generateMnemonic, mnDecode, seedFromMnemonic, MNEMONIC_WORDS } from '../core/mnemonic';
import { identityFromSeed } from '../core/keys';
import { Vault, WrongPasswordError } from '../core/vault';
import { IdbBackend } from '../client/idb';
import { SessionClient } from '../client/client';
import { openAccount } from '../client/accounts';
import { Modal, Spinner, passwordStrength, Confirm } from './components';
import { RelaySettings, choosePendingRelays, pendingRelayChoice, relaySummary, transport, type RelayChoice } from './relays';
import { copyText } from './util';
import { clientHooks } from './platform';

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

/** `adding`: another account for this browser, with its own app password */
export function Welcome(props: Props & { adding?: boolean; onCancel?: () => void }) {
  const [mode, setMode] = useState<'start' | 'create' | 'restore' | 'name' | 'password'>('start');
  const [mnemonic, setMnemonic] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [name, setName] = useState('');

  if (mode === 'create') {
    return (
      <ShowRecovery
        mnemonic={mnemonic}
        onBack={() => setMode('start')}
        onNext={() => {
          setRestoring(false);
          setMode('name');
        }}
      />
    );
  }
  if (mode === 'restore') {
    return (
      <EnterRecovery
        onBack={() => setMode('start')}
        onNext={m => {
          setMnemonic(m);
          setRestoring(true);
          setMode('password');
        }}
      />
    );
  }
  if (mode === 'name') {
    return (
      <div class="onboarding">
        <div class="card">
          <Brand />
          <h2>Pick your display name</h2>
          <p class="muted">This is what people see when you message them. You can change it any time.</p>
          <form
            onSubmit={e => {
              e.preventDefault();
              if (name.trim()) setMode('password');
            }}
          >
            <input class="input" maxLength={100} placeholder="Enter a display name" value={name} onInput={e => setName((e.target as HTMLInputElement).value)} autoFocus />
            <div class="row-between">
              <button type="button" class="btn ghost" onClick={() => setMode('create')}>
                Back
              </button>
              <button class="btn primary" disabled={!name.trim()}>
                Continue
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }
  if (mode === 'password') {
    return (
      <SetPassword
        restoring={restoring}
        adding={!!props.adding}
        onBack={() => setMode(restoring ? 'restore' : 'name')}
        onDone={async password => {
          await yieldToUi();
          const backend = new IdbBackend();
          // every account in this browser is opened by its own password
          const vault = (await Vault.exists(backend)) ? await Vault.addAccount(backend, password) : await Vault.create(backend, password);
          const seed = seedFromMnemonic(mnemonic);
          const client = await SessionClient.createAccount(vault, transport, seed, { displayName: restoring ? undefined : name.trim(), restoring }, clientHooks());
          seed.fill(0);
          if (pendingRelayChoice) client.updateSettings(pendingRelayChoice);
          props.onReady(client);
        }}
      />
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
            <button
              class="btn primary big"
              onClick={() => {
                setMnemonic(generateMnemonic());
                setMode('create');
              }}
            >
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
          <button
            class="btn primary big"
            onClick={() => {
              setMnemonic(generateMnemonic());
              setMode('create');
            }}
          >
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

function ShowRecovery(props: { mnemonic: string; onBack: () => void; onNext: () => void }) {
  const [saved, setSaved] = useState(false);
  const words = props.mnemonic.split(' ');
  return (
    <div class="onboarding">
      <div class="card">
        <Brand />
        <h2>Your recovery password</h2>
        <p class="muted">
          These 13 words are the only way to sign in to your account on a new device. Write them down and keep them somewhere safe and private. Anyone with them
          can read your messages.
        </p>
        <ol class="mnemonic-grid" data-testid="mnemonic">
          {words.map((w, i) => (
            <li key={i}>
              <span class="idx">{i + 1}</span>
              {w}
            </li>
          ))}
        </ol>
        <button class="btn ghost small" onClick={() => void copyText(props.mnemonic)}>
          Copy to clipboard
        </button>
        <label class="check">
          <input type="checkbox" checked={saved} onChange={e => setSaved((e.target as HTMLInputElement).checked)} />I have saved my recovery password
        </label>
        <div class="row-between">
          <button class="btn ghost" onClick={props.onBack}>
            Back
          </button>
          <button class="btn primary" disabled={!saved} onClick={props.onNext}>
            Continue
          </button>
        </div>
      </div>
    </div>
  );
}

function EnterRecovery(props: { onBack: () => void; onNext: (m: string) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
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
  return (
    <div class="onboarding">
      <div class="card">
        <Brand />
        <h2>Sign in with your recovery password</h2>
        <p class="muted">Enter the 13 words of your Session recovery password (from the Session app: Settings → Recovery password).</p>
        <form
          onSubmit={e => {
            e.preventDefault();
            try {
              mnDecode(normalized);
              props.onNext(normalized);
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        >
          <textarea
            class="input mono"
            rows={4}
            spellcheck={false}
            autoComplete="off"
            autoCapitalize="off"
            placeholder="word1 word2 word3 …"
            value={text}
            onInput={e => {
              setText((e.target as HTMLTextAreaElement).value);
              setError(null);
            }}
            data-testid="recovery-input"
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
          {error && <div class="error-text">{error}</div>}
          <div class="row-between">
            <button type="button" class="btn ghost" onClick={props.onBack}>
              Back
            </button>
            <button class="btn primary" disabled={count !== 13}>
              Continue
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function SetPassword(props: { restoring: boolean; adding: boolean; onBack: () => void; onDone: (pw: string) => Promise<void> }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const strength = passwordStrength(pw);
  const ok = pw.length >= 8 && pw === pw2;
  return (
    <div class="onboarding">
      <div class="card">
        <Brand />
        <h2>Set an app password</h2>
        <p class="muted">
          Everything Session Web keeps in this browser — your keys, messages, contacts and media — is encrypted with a key derived from this password (Argon2id).
          You will need it every time you open Session Web. It cannot be recovered: if you forget it, sign in again with your recovery password.
        </p>
        {props.adding && <p class="muted small">Each account in this browser has its own app password. Choose one that you do not use for another account here.</p>}
        <form
          onSubmit={async e => {
            e.preventDefault();
            if (!ok || busy) return;
            setBusy(true);
            setError(null);
            try {
              await props.onDone(pw);
            } catch (err) {
              setError((err as Error).message);
              setBusy(false);
            }
          }}
        >
          <input class="input" type="password" autoComplete="new-password" placeholder="App password (min. 8 characters)" value={pw} onInput={e => setPw((e.target as HTMLInputElement).value)} autoFocus data-testid="password" />
          <div class="strength">
            <div class={`bar s${strength.score}`} />
            {pw && <span class="muted small">{strength.label}</span>}
          </div>
          <input class="input" type="password" autoComplete="new-password" placeholder="Confirm app password" value={pw2} onInput={e => setPw2((e.target as HTMLInputElement).value)} data-testid="password2" />
          {pw2 && pw !== pw2 && <div class="error-text">Passwords do not match</div>}
          {error && <div class="error-text">{error}</div>}
          <div class="row-between">
            <button type="button" class="btn ghost" disabled={busy} onClick={props.onBack}>
              Back
            </button>
            <button class="btn primary" disabled={!ok || busy}>
              {busy ? (
                <>
                  <Spinner small /> Encrypting…
                </>
              ) : props.restoring ? (
                'Sign in'
              ) : (
                'Create account'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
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
              const vault = await Vault.unlock(new IdbBackend(), pw);
              setPw('');
              // the account this password belongs to
              const client = await openAccount(vault, transport, clientHooks());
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
