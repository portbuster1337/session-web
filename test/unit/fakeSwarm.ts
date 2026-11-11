// A simulated swarm for client tests: just enough of the storage server (retrieve after last_hash,
// store, delete, delete_before, expire; batch and sequence), plus helpers to run SessionClients on it.
import { sodium, sodiumReady } from '../../src/core/sodium';
import { fromBase64, fromHex, randomBytes, toBase64, toHex, utf8 } from '../../src/core/bytes';
import { identityFromSeed, type Identity } from '../../src/core/keys';
import { encodeFor1o1 } from '../../src/core/protocol';
import { MemoryBackend, Vault } from '../../src/core/vault';
import type { Snode, Transport } from '../../src/core/net/types';
import { SessionClient } from '../../src/client/client';
import * as M from '../../src/client/messages';

await sodiumReady();

/** the one service node of the fake swarm (it signs its answers to deletions) */
const NODE_KEYS = sodium().crypto_sign_keypair();
export const NODE: Snode = { ip: '127.0.0.1', port: 1, ed25519: toHex(NODE_KEYS.publicKey), x25519: 'b'.repeat(64) };

export type Stored = { ns: number; hash: string; data: string; timestamp: number; expiration: number };

/** Just enough of a storage server swarm. */
export class FakeSwarm {
  store = new Map<string, Array<Stored>>();
  requests: Array<{ pubkey: string; method: string; params: Record<string, unknown> }> = [];
  private n = 0;
  private clock = Date.now();

  messages(pubkey: string, ns?: number) {
    return (this.store.get(pubkey) ?? []).filter(m => ns === undefined || m.ns === ns);
  }

  handle(pubkey: string, req: { method: string; params: Record<string, unknown> }) {
    this.requests.push({ pubkey, ...req });
    const p = req.params;
    const list = this.store.get(pubkey) ?? [];
    this.store.set(pubkey, list);
    switch (req.method) {
      case 'retrieve': {
        const ns = (p.namespace as number) ?? 0;
        const inNs = list.filter(m => m.ns === ns);
        const i = p.last_hash ? inNs.findIndex(m => m.hash === p.last_hash) : -1;
        return { code: 200, body: { messages: inNs.slice(i + 1).map(m => ({ hash: m.hash, data: m.data, timestamp: m.timestamp, expiration: m.expiration })), more: false } };
      }
      case 'store': {
        const hash = `h${++this.n}-${toHex(randomBytes(4))}`;
        const ts = Math.max(++this.clock, p.timestamp as number);
        list.push({ ns: (p.namespace as number) ?? 0, hash, data: p.data as string, timestamp: ts, expiration: ts + (p.ttl as number) });
        return { code: 200, body: { hash } };
      }
      case 'delete': {
        const del = new Set(p.messages as Array<string>);
        this.store.set(pubkey, list.filter(m => !del.has(m.hash)));
        return { code: 200, body: { swarm: {} } };
      }
      case 'delete_before': {
        // like the storage server: signed by the account's Ed25519 key, "delete_before" || namespace || before
        const ns = (p.namespace as number | undefined) ?? 0;
        const before = p.before as number;
        const ok = sodium().crypto_sign_verify_detached(fromBase64(p.signature as string), utf8(`delete_before${ns === 0 ? '' : ns}${before}`), fromHex(p.pubkey_ed25519 as string));
        if (!ok) return { code: 401, body: {} };
        const hit = (m: Stored) => m.ns === ns && m.timestamp < before;
        const deleted = list.filter(hit).map(m => m.hash).sort();
        this.store.set(pubkey, list.filter(m => !hit(m)));
        const sig = sodium().crypto_sign_detached(utf8(`${pubkey}${before}${deleted.join('')}`), NODE_KEYS.privateKey);
        return { code: 200, body: { swarm: { [NODE.ed25519]: { deleted, signature: toBase64(sig) } } } };
      }
      case 'expire':
        return { code: 200, body: { swarm: {} } };
      default:
        return { code: 400, body: {} };
    }
  }
}

export const offline: Transport = {
  seed: async () => {
    throw new Error('offline');
  },
  onion: async () => {
    throw new Error('offline');
  },
  probe: async () => {
    throw new Error('offline');
  },
};

export function attach(c: SessionClient, swarm: FakeSwarm) {
  c.net.syncTime = async () => undefined;
  c.net.getSwarm = (async () => [NODE]) as typeof c.net.getSwarm;
  c.net.swarmBatch = (async (pubkey: string, build: (n: Snode) => Array<{ method: string; params: Record<string, unknown> }>) => ({
    node: NODE,
    results: build(NODE).map(r => swarm.handle(pubkey, r)),
  })) as unknown as typeof c.net.swarmBatch;
  c.groups.pollGroup = async () => undefined;
  c.downloadAvatar = async () => undefined;
  return c;
}

export async function device(swarm: FakeSwarm, seed: Uint8Array, opts: { name?: string; restoring: boolean; backend?: MemoryBackend }) {
  const vault = await Vault.create(opts.backend ?? new MemoryBackend(), 'pw', { ops: 1, mem: 8 * 1024 * 1024 });
  return { client: attach(await SessionClient.createAccount(vault, offline, seed, { displayName: opts.name, restoring: opts.restoring }), swarm), vault };
}

/** One poll, then pushing whatever changed (what the poll/push timers do in the app). */
export async function sync(...clients: Array<SessionClient>) {
  for (const c of clients) {
    await c.pollOnce();
    await c.pushConfigs();
  }
}

/** A message from someone else into our swarm. */
export function deliver(swarm: FakeSwarm, to: string, from: Identity, content: Uint8Array, sentAt: number) {
  swarm.handle(to, { method: 'store', params: { namespace: 0, timestamp: sentAt, ttl: 14 * 86400_000, data: Buffer.from(encodeFor1o1(content, from, sentAt, to)).toString('base64') } });
}

export const person = (name: string) => ({ id: identityFromSeed(randomBytes(32)), name });
export const visible = (from: { name: string }, sentAt: number, body: string) =>
  M.visibleMessage({ sentAt, body, profile: { displayName: from.name, updatedAtSeconds: Math.floor(sentAt / 1000) }, expiration: { mode: 'off', seconds: 0 } });

