import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import './styles.css';
import { sodiumReady } from '../core/sodium';
import { Vault } from '../core/vault';
import { IdbBackend } from '../client/idb';
import { Welcome, Unlock } from './onboarding';
import { Shell } from './app';
import { Spinner } from './components';
import { applySystemTheme, onSystemThemeChange } from './theme';

type Stage = { kind: 'boot' } | { kind: 'error'; message: string } | { kind: 'welcome' } | { kind: 'add' } | { kind: 'unlock' } | { kind: 'app' };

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
        setStage(exists ? { kind: 'unlock' } : { kind: 'welcome' });
      } catch (e) {
        setStage({ kind: 'error', message: (e as Error).message });
      }
    })();
  }, []);

  // until an account is open, the screens follow the system's light or dark mode
  useEffect(() => (stage.kind === 'app' ? undefined : onSystemThemeChange(applySystemTheme)), [stage.kind]);

  // the account is open in the session (ui/session.ts), connected through its own choice of relays
  const ready = () => setStage({ kind: 'app' });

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
      return <Shell />;
  }
}

render(<Root />, document.getElementById('app')!);
