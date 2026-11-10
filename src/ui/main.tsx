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

type Stage = { kind: 'boot' } | { kind: 'error'; message: string } | { kind: 'welcome' } | { kind: 'unlock' } | { kind: 'app'; client: SessionClient };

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

  const ready = (client: SessionClient) => {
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
    case 'unlock':
      return (
        <Unlock
          onReady={ready}
          onReset={async () => {
            await new IdbBackend().destroy();
            location.reload();
          }}
        />
      );
    case 'app':
      return <App client={stage.client} onLock={() => lockAndReload(stage.client)} />;
  }
}

render(<Root />, document.getElementById('app')!);
