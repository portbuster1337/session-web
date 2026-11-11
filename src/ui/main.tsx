import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import './styles.css';
import { sodiumReady } from '../core/sodium';
import { Vault } from '../core/vault';
import { IdbBackend } from '../client/idb';
import type { SessionClient } from '../client/client';
import { Welcome, Unlock } from './onboarding';
import { App, lockAndReload } from './app';
import { Spinner } from './components';
import { applySystemTheme, onSystemThemeChange } from './theme';
import { relaysFor, transport } from './relays';

type Stage =
  | { kind: 'boot' }
  | { kind: 'error'; message: string }
  | { kind: 'welcome' }
  | { kind: 'add' }
  | { kind: 'unlock' }
  | { kind: 'app'; client: SessionClient };

/** set by "Add Account" in the app, which locks the account and reloads */
const ADD_ACCOUNT_HASH = '#add-account';

applySystemTheme();

function Root() {
  const [stage, setStage] = useState<Stage>({ kind: 'boot' });

  useEffect(() => {
    (async () => {
      try {
        if (!window.isSecureContext) throw new Error('Session Web must be opened over https:// or from localhost.');
        if (!('indexedDB' in window)) throw new Error('This browser does not support IndexedDB.');
        await sodiumReady();
        const exists = await Vault.exists(new IdbBackend());
        const adding = location.hash === ADD_ACCOUNT_HASH;
        if (adding) history.replaceState(null, '', location.pathname + location.search);
        setStage(!exists ? { kind: 'welcome' } : adding ? { kind: 'add' } : { kind: 'unlock' });
      } catch (e) {
        setStage({ kind: 'error', message: (e as Error).message });
      }
    })();
  }, []);

  // until an account is open, the screens follow the system's light or dark mode
  useEffect(() => (stage.kind === 'app' ? undefined : onSystemThemeChange(applySystemTheme)), [stage.kind]);

  const ready = (client: SessionClient) => {
    // the account's own choice of relay, before it connects
    transport.setRelays(relaysFor(client.settings));
    transport.onStatus = () => client.emit();
    client.start();
    setStage({ kind: 'app', client });
    const lock = () => lockAndReload(client);
    window.addEventListener('pagehide', () => void client.flush());
    (window as unknown as { __lock?: () => void }).__lock = lock;
  };

  switch (stage.kind) {
    case 'boot':
      return (
        <div class="center-screen">
          <Spinner />
        </div>
      );
    case 'error':
      return (
        <div class="center-screen">
          <div class="card narrow">
            <h2>Cannot start Session Web</h2>
            <p class="error-text">{stage.message}</p>
          </div>
        </div>
      );
    case 'welcome':
      return <Welcome onReady={ready} />;
    case 'add':
      return <Welcome adding onReady={ready} onCancel={() => setStage({ kind: 'unlock' })} />;
    case 'unlock':
      return (
        <Unlock
          onReady={ready}
          onAddAccount={() => setStage({ kind: 'add' })}
          onReset={async () => {
            await new IdbBackend().destroy();
            location.reload();
          }}
        />
      );
    case 'app':
      return <App client={stage.client} onLock={() => lockAndReload(stage.client)} onAddAccount={() => lockAndReload(stage.client, ADD_ACCOUNT_HASH)} />;
  }
}

render(<Root />, document.getElementById('app')!);
