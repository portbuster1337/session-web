// Which relay the browser uses to reach the Session network (see core/net/wispTransport.ts).
import { useState } from 'preact/hooks';
import type { RelayMode, Settings } from '../client/types';
import { DEFAULT_RELAYS, WispTransport, normalizeRelayUrl, sameOriginRelay, validRelayUrl } from '../core/net/wispTransport';
import { utf8 } from '../core/bytes';
import { Spinner } from './components';

/** the page is served by server/relay.mjs on this computer, which has a relay at ./wisp/ */
export const servedLocally = typeof location !== 'undefined' && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
export const LOCAL_RELAY = servedLocally ? sameOriginRelay(location) : 'ws://127.0.0.1:8787/wisp/';

export type RelayChoice = Pick<Settings, 'relayMode' | 'customRelays'>;

export const RELAY_NAMES: Record<string, string> = {
  'wss://wisp-server.wasmer.app/': 'Wasmer',
  'wss://anura.pro/': 'AnuraOS',
};

export function relaysFor(c: RelayChoice): Array<string> {
  switch (c.relayMode) {
    case 'public':
      return [...DEFAULT_RELAYS];
    case 'local':
      return [LOCAL_RELAY];
    case 'custom': {
      const l = c.customRelays.filter(validRelayUrl);
      return l.length ? l : [...DEFAULT_RELAYS];
    }
    default:
      return servedLocally ? [LOCAL_RELAY] : [...DEFAULT_RELAYS];
  }
}

/** chosen on the welcome screens, for the account about to be created */
export let pendingRelayChoice: RelayChoice | null = null;

export function choosePendingRelays(c: RelayChoice) {
  pendingRelayChoice = c;
}

export function relaySummary(c: RelayChoice): string {
  const names = relaysFor(c).map(u => RELAY_NAMES[u] ?? (u === LOCAL_RELAY ? 'this computer' : new URL(u).host));
  return names.length > 1 ? `${names[0]}, then ${names.slice(1).join(', then ')}` : names[0];
}

/**
 * How long a relay takes to fetch the service node list from a seed node (TLS pinned), or an error.
 * A relay is tried up to 3 times (a second apart) before it counts as failing: one refused
 * connection says little about whether it works.
 */
export async function testRelay(url: string, attempts = 3): Promise<{ ms: number; tries: number }> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    if (i) await new Promise(r => setTimeout(r, 1000));
    const t = new WispTransport([url]);
    const t0 = performance.now();
    try {
      const body = utf8(JSON.stringify({ jsonrpc: '2.0', method: 'get_n_service_nodes', params: { limit: 1, fields: { public_ip: true } } }));
      const r = await t.seed(['seed1.getsession.org', 'seed2.getsession.org', 'seed3.getsession.org'][Math.floor(Math.random() * 3)], body, 15000);
      if (r.status !== 200) throw new Error(`seed node answered ${r.status}`);
      return { ms: Math.round(performance.now() - t0), tries: i + 1 };
    } catch (e) {
      last = e;
    } finally {
      t.close();
    }
  }
  throw last instanceof Error ? last : new Error('relay test failed');
}

function parseList(text: string): { urls: Array<string>; bad: Array<string> } {
  const urls: Array<string> = [];
  const bad: Array<string> = [];
  for (const line of text.split(/\s+/).map(s => s.trim()).filter(Boolean)) {
    if (!validRelayUrl(line)) bad.push(line);
    else {
      const u = normalizeRelayUrl(line);
      if (!urls.includes(u)) urls.push(u);
    }
  }
  return { urls, bad };
}

/** The relay choice, as on Settings → Network and the welcome screen. */
export function RelaySettings(props: { value: RelayChoice; onChange: (c: RelayChoice) => void }) {
  const { value } = props;
  const [text, setText] = useState(value.customRelays.join('\n'));
  const [results, setResults] = useState<Record<string, string>>({});
  const [testing, setTesting] = useState(false);
  const parsed = parseList(text);
  const set = (mode: RelayMode) => props.onChange({ relayMode: mode, customRelays: mode === 'custom' ? parsed.urls : value.customRelays });
  const options: Array<{ mode: RelayMode; label: string; hint: string }> = [
    {
      mode: 'auto',
      label: 'Automatic',
      hint: servedLocally ? 'The relay on this computer, which serves this page.' : 'The public relays: Wasmer, then AnuraOS if it is down.',
    },
    { mode: 'public', label: 'Public relays', hint: `${DEFAULT_RELAYS.map(u => `${RELAY_NAMES[u]} (${u})`).join(', then ')} if the first is down.` },
    { mode: 'local', label: 'Relay on this computer', hint: `${LOCAL_RELAY}, started with npm start from the source code.` },
    { mode: 'custom', label: 'Custom relays', hint: 'Any Wisp relays (wss://…), one per line, tried in order.' },
  ];
  const test = async () => {
    setTesting(true);
    const list = relaysFor(value.relayMode === 'custom' ? { relayMode: 'custom', customRelays: parsed.urls } : value);
    setResults({});
    await Promise.all(
      list.map(async u => {
        try {
          const { ms, tries } = await testRelay(u);
          setResults(r => ({ ...r, [u]: `works (${ms} ms${tries > 1 ? `, at try ${tries} of 3` : ''})` }));
        } catch (e) {
          setResults(r => ({ ...r, [u]: `failed: ${(e as Error).message}` }));
        }
      })
    );
    setTesting(false);
  };
  return (
    <div class="relay-settings" data-testid="relay-settings">
      <div class="radio-list">
        {options.map(o => (
          <label class="radio-row" key={o.mode}>
            <input type="radio" name="relay-mode" checked={value.relayMode === o.mode} onChange={() => set(o.mode)} data-testid={`relay-${o.mode}`} />
            <span>
              {o.label}
              <small class="muted block">{o.hint}</small>
            </span>
          </label>
        ))}
      </div>
      {value.relayMode === 'custom' && (
        <>
          <textarea
            class="input mono"
            rows={3}
            spellcheck={false}
            placeholder="wss://relay.example.org/"
            value={text}
            onInput={e => {
              const t = (e.target as HTMLTextAreaElement).value;
              setText(t);
              const p = parseList(t);
              props.onChange({ relayMode: 'custom', customRelays: p.urls });
            }}
            data-testid="custom-relays"
          />
          {parsed.bad.length > 0 && <div class="error-text small">Not a relay address: {parsed.bad.join(', ')} (use wss://, or ws:// to this computer)</div>}
          {!parsed.urls.length && <div class="muted small">Until you add one, the public relays are used.</div>}
        </>
      )}
      <div class="row">
        <button type="button" class="btn ghost small" onClick={() => void test()} disabled={testing} data-testid="test-relays">
          {testing ? <Spinner small /> : 'Test'}
        </button>
      </div>
      {Object.keys(results).length > 0 && (
        <ul class="feature-list small" data-testid="relay-test-results">
          {Object.entries(results).map(([u, r]) => (
            <li key={u}>
              <span class="mono">{u}</span>: {r}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
