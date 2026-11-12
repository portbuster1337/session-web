// The accounts open in this page (client/session.ts): each with its own connection, through the
// relays it chose.
import { AccountSession } from '../client/session';
import { IdbBackend } from '../client/idb';
import { WispTransport } from '../core/net/wispTransport';
import { revokeAllObjectUrls } from './hooks';
import { clientHooks } from './platform';
import { relaysFor } from './relays';

export const session: AccountSession<WispTransport> = new AccountSession<WispTransport>({
  backend: () => new IdbBackend(),
  transport: () => new WispTransport(relaysFor({ relayMode: 'auto', customRelays: [] })),
  configure: (t, client) => {
    t.setRelays(relaysFor(client.settings));
    t.onStatus = () => client.emit();
  },
  close: t => t.close(),
  hooks: () => clientHooks(() => session.clients.size > 1),
});

/** Locks every account and reloads (nothing of them stays in memory). */
export function lockEverything() {
  void session.lockAll().finally(() => {
    revokeAllObjectUrls();
    location.reload();
  });
}
