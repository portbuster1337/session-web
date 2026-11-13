import {
  OnionPathError,
  ServerDest,
  ServerOnionResult,
  V4Request,
  buildServerOnion,
  buildSnodeOnion,
  parseServerOnionResponse,
  parseSnodeOnionResponse,
} from './onion';
import { Snode, Transport, TransportError, parseSnode } from './types';
import { fromUtf8, utf8 } from '../bytes';

export type NetLog = (level: 'debug' | 'info' | 'warn' | 'error', msg: string) => void;

export type NetState = {
  pool: Array<Snode>;
  poolFetchedAt: number;
  guards: Array<string>;
  swarms: Record<string, Array<string>>;
};

export class SnodeError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: string
  ) {
    super(`snode returned ${status}${body ? `: ${body.slice(0, 160)}` : ''}`);
  }
}

export class ClockOutOfSyncError extends Error {
  constructor() {
    super('Your clock is out of sync with the Session network. Check your system clock.');
  }
}

const MIN_POOL = 12;
const POOL_MAX_AGE_MS = 24 * 3600 * 1000;
/** session-desktop SnodePoolConstants.requiredSnodesForAgreement */
const REQUIRED_SNODES_FOR_AGREEMENT = 24;
/** session-desktop SeedNodeAPI seed nodes (port 4443, certificates pinned by the relay) */
const SEED_HOSTS = ['seed1.getsession.org', 'seed2.getsession.org', 'seed3.getsession.org'];
const DESIRED_GUARDS = 2;
const HOPS = 3;
const PATH_FAILURE_THRESHOLD = 3;
const SNODE_FAILURE_THRESHOLD = 3;
const RPC_TIMEOUT = 15000;

function subnet24(ip: string) {
  return ip.slice(0, ip.lastIndexOf('.'));
}

function shuffle<T>(arr: Array<T>): Array<T> {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function uniqueSnodes(list: Array<Snode>): Array<Snode> {
  const seen = new Set<string>();
  return list.filter(n => !seen.has(n.ed25519) && seen.add(n.ed25519));
}

function sample<T>(arr: Array<T>): T | undefined {
  if (!arr.length) return undefined;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return arr[buf[0] % arr.length];
}

export type BatchResult = { code: number; body: Record<string, unknown> };

export class Network {
  private pool: Array<Snode> = [];
  private poolFetchedAt = 0;
  private guards: Array<Snode> = [];
  private paths: Array<Array<Snode>> = [];
  private pathFailures = new Map<string, number>();
  private snodeFailures = new Map<string, number>();
  private swarms = new Map<string, Array<string>>();
  private offsets: Array<number> = [];
  private building: Promise<void> | null = null;
  private poolPromise: Promise<void> | null = null;
  private timeSynced = false;
  /** called whenever pool/paths/swarms change (to persist encrypted state, update UI) */
  onChange: (() => void) | null = null;
  stats = { onionRequests: 0, failures: 0 };
  /** where the current service node list came from */
  poolSource: 'seed' | 'snodes' | null = null;

  constructor(
    private readonly transport: Transport,
    private readonly log: NetLog = () => {}
  ) {}

  // ---------------------------------------------------------------------- time

  now(): number {
    return Date.now() - this.offset();
  }

  private offset(): number {
    if (!this.offsets.length) return 0;
    return Math.floor(this.offsets.reduce((a, b) => a + b, 0) / this.offsets.length);
  }

  noteNetworkTime(t: unknown) {
    if (typeof t === 'number' && t > 1609419600000) {
      this.offsets.push(Date.now() - t);
      if (this.offsets.length > 10) this.offsets.shift();
      this.timeSynced = true;
    }
  }

  // ---------------------------------------------------------------------- state

  exportState(): NetState {
    const swarms: Record<string, Array<string>> = {};
    for (const [k, v] of this.swarms) swarms[k] = v;
    return {
      pool: this.pool,
      poolFetchedAt: this.poolFetchedAt,
      guards: this.guards.map(g => g.ed25519),
      swarms,
    };
  }

  importState(s: NetState | undefined | null) {
    if (!s) return;
    this.pool = (s.pool ?? []).map(n => parseSnode(n)).filter(Boolean) as Array<Snode>;
    this.poolFetchedAt = s.poolFetchedAt ?? 0;
    const byEd = new Map(this.pool.map(n => [n.ed25519, n]));
    this.guards = (s.guards ?? []).map(g => byEd.get(g)).filter(Boolean) as Array<Snode>;
    this.swarms = new Map(Object.entries(s.swarms ?? {}));
  }

  private changed() {
    try {
      this.onChange?.();
    } catch {
      /* ignore */
    }
  }

  getPathsForDisplay(): Array<Array<{ ip: string; ed25519: string }>> {
    return this.paths.map(p => p.map(n => ({ ip: n.ip, ed25519: n.ed25519 })));
  }

  get poolSize() {
    return this.pool.length;
  }

  // ---------------------------------------------------------------------- pool

  async ensurePool(force = false): Promise<void> {
    const stale = Date.now() - this.poolFetchedAt > POOL_MAX_AGE_MS;
    if (!force && this.pool.length >= MIN_POOL && !stale) return;
    if (!force && this.pool.length >= MIN_POOL && stale) {
      // refresh in the background, keep using the cached pool meanwhile
      void this.refreshPool().catch(e => this.log('warn', `pool refresh failed: ${e.message}`));
      return;
    }
    await this.refreshPool();
  }

  /** session-desktop SeedNodeAPI.getSnodesFromSeedUrl, from a random seed node */
  private async snodesFromSeeds(): Promise<Array<Snode>> {
    const body = utf8(
      JSON.stringify({
        jsonrpc: '2.0',
        method: 'get_n_service_nodes',
        params: {
          active_only: true,
          fields: { public_ip: true, storage_port: true, pubkey_x25519: true, pubkey_ed25519: true, requested_unlock_height: true, height: true },
        },
      })
    );
    let lastErr: unknown;
    for (const host of shuffle(SEED_HOSTS)) {
      try {
        const r = await this.transport.seed(host, body, 15000);
        if (r.status !== 200) throw new Error(`seed ${host} returned ${r.status}`);
        const states = JSON.parse(fromUtf8(r.body))?.result?.service_node_states;
        if (!Array.isArray(states)) throw new Error(`invalid reply from ${host}`);
        const list = uniqueSnodes(states.map(parseSnode).filter(Boolean) as Array<Snode>);
        if (list.length < MIN_POOL) throw new Error(`too few service nodes from ${host} (${list.length})`);
        this.log('info', `snode list: ${list.length} from ${host}`);
        return list;
      } catch (e) {
        lastErr = e;
        this.log('warn', `seed node ${host}: ${(e as Error).message}`);
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('all seed nodes failed');
  }

  /** session-desktop ServiceNodesList.getSnodePoolFromSnode (an onion request) */
  private async snodesFromSnode(target: Snode): Promise<Array<Snode>> {
    const [r] = await this.batchOnce(
      target,
      [
        {
          method: 'oxend_request',
          params: {
            endpoint: 'get_service_nodes',
            params: { active_only: true, fields: { public_ip: true, storage_port: true, pubkey_x25519: true, pubkey_ed25519: true } },
          },
        },
      ],
      'batch',
      10000
    );
    const states = (r?.body as { result?: { service_node_states?: unknown } } | undefined)?.result?.service_node_states;
    if (r?.code !== 200 || !Array.isArray(states)) throw new Error('invalid service node list from a snode');
    return uniqueSnodes(states.map(parseSnode).filter(Boolean) as Array<Snode>);
  }

  /**
   * session-desktop tryToGetConsensusWithSnodesWithRetries: the list three random service nodes
   * agree on (at least 24 nodes in common), so a refresh does not depend on the seed nodes.
   */
  private async snodesFromConsensus(): Promise<Array<Snode>> {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const targets = shuffle(this.pool).slice(0, 3);
        if (targets.length < 3) throw new Error('not enough snodes');
        const lists = await Promise.all(targets.map(t => this.snodesFromSnode(t)));
        const key = (n: Snode) => `${n.ip}:${n.port}`;
        const others = lists.slice(1).map(l => new Set(l.map(key)));
        const common = lists[0].filter(n => others.every(o => o.has(key(n))));
        if (common.length < REQUIRED_SNODES_FOR_AGREEMENT) throw new Error(`inconsistent snode pools (${common.length} in common)`);
        return common;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('no snode consensus');
  }

  private refreshPool(): Promise<void> {
    if (!this.poolPromise) {
      this.poolPromise = (async () => {
        let list: Array<Snode> | null = null;
        let source: 'seed' | 'snodes' = 'snodes';
        // like session-desktop: refresh from the service nodes themselves, the seed nodes are the fallback
        if (this.pool.length >= MIN_POOL) {
          try {
            list = await this.snodesFromConsensus();
            this.log('info', `snode list: ${list.length} agreed on by 3 service nodes`);
          } catch (e) {
            this.log('warn', `snode list from service nodes failed (${(e as Error).message}), using a seed node`);
          }
        }
        if (!list) {
          list = await this.snodesFromSeeds();
          source = 'seed';
        }
        this.poolSource = source;
        this.pool = shuffle(list);
        this.poolFetchedAt = Date.now();
        const eds = new Set(this.pool.map(n => n.ed25519));
        this.guards = this.guards.filter(g => eds.has(g.ed25519));
        this.paths = this.paths.filter(p => p.every(n => eds.has(n.ed25519)));
        for (const [k, v] of this.swarms) this.swarms.set(k, v.filter(e => eds.has(e)));
        this.pathFailures.clear();
        this.snodeFailures.clear();
        this.log('info', `snode pool refreshed: ${this.pool.length} nodes`);
        this.changed();
      })().finally(() => {
        this.poolPromise = null;
      });
    }
    return this.poolPromise;
  }

  private snodeByEd(ed: string): Snode | undefined {
    return this.pool.find(n => n.ed25519 === ed);
  }

  private dropSnode(ed: string, reason: string) {
    const before = this.pool.length;
    this.pool = this.pool.filter(n => n.ed25519 !== ed);
    for (const [k, v] of this.swarms) this.swarms.set(k, v.filter(e => e !== ed));
    if (this.guards.some(g => g.ed25519 === ed)) {
      this.guards = this.guards.filter(g => g.ed25519 !== ed);
    }
    const hadPath = this.paths.some(p => p.some(n => n.ed25519 === ed));
    this.paths = this.paths.filter(p => !p.some(n => n.ed25519 === ed));
    this.snodeFailures.delete(ed);
    if (before !== this.pool.length || hadPath) {
      this.log('warn', `dropping snode ${ed.slice(0, 8)}…: ${reason}`);
      this.changed();
    }
  }

  private snodeFailed(ed: string, reason: string) {
    const c = (this.snodeFailures.get(ed) ?? 0) + 1;
    this.snodeFailures.set(ed, c);
    if (c >= SNODE_FAILURE_THRESHOLD) this.dropSnode(ed, reason);
  }

  // ---------------------------------------------------------------------- paths

  /**
   * session-desktop testGuardNode: is a candidate guard reachable? (desktop asks for our swarm here;
   * the anonymous `info` request tells the same without revealing who we are)
   */
  private async probeGuard(n: Snode): Promise<boolean> {
    try {
      const r = await this.transport.probe(n, utf8(JSON.stringify({ method: 'info', params: {} })), 10000);
      if (r.status !== 200) return false;
      const j = JSON.parse(fromUtf8(r.body));
      this.noteNetworkTime(j?.timestamp ?? j?.t);
      return typeof j === 'object' && j !== null && ('version' in j || 'timestamp' in j || 't' in j);
    } catch {
      return false;
    }
  }

  private async selectGuards(): Promise<void> {
    const inUse = new Set(this.guards.map(g => g.ed25519));
    let candidates = shuffle(this.pool.filter(n => !inUse.has(n.ed25519)));
    let attempts = 0;
    while (this.guards.length < DESIRED_GUARDS) {
      if (attempts++ > 6 || !candidates.length) {
        throw new Error(`could not find enough reachable guard nodes (${this.guards.length})`);
      }
      const batch = candidates.splice(0, DESIRED_GUARDS - this.guards.length + 1);
      const ok = await Promise.all(batch.map(n => this.probeGuard(n)));
      batch.forEach((n, i) => {
        if (ok[i] && this.guards.length < DESIRED_GUARDS && !this.guards.some(g => subnet24(g.ip) === subnet24(n.ip))) {
          this.guards.push(n);
        }
      });
      candidates = candidates.filter(n => !this.guards.some(g => subnet24(g.ip) === subnet24(n.ip)));
    }
  }

  private buildPaths(): Promise<void> {
    if (!this.building) {
      this.building = (async () => {
        await this.ensurePool();
        await this.selectGuards();
        const guardEds = new Set(this.guards.map(g => g.ed25519));
        // one node per /24 subnet, weighted like session-desktop's getWeightedSingleSnodePerSubnet
        const bySubnet = new Map<string, Array<Snode>>();
        for (const n of this.pool) {
          if (guardEds.has(n.ed25519)) continue;
          const k = subnet24(n.ip);
          bySubnet.set(k, [...(bySubnet.get(k) ?? []), n]);
        }
        const usedSubnets = new Set(this.guards.map(g => subnet24(g.ip)));
        let others = shuffle([...bySubnet.entries()].filter(([k]) => !usedSubnets.has(k)).map(([, v]) => sample(v) as Snode));
        const paths: Array<Array<Snode>> = [];
        for (const guard of shuffle(this.guards)) {
          const path = [guard];
          while (path.length < HOPS) {
            const n = others.pop();
            if (!n) throw new Error('not enough snodes to build onion paths');
            path.push(n);
          }
          paths.push(path);
        }
        this.paths = paths;
        others = [];
        this.log('info', `built ${paths.length} onion paths`);
        this.changed();
      })().finally(() => {
        this.building = null;
      });
    }
    return this.building;
  }

  async getPath(exclude?: Snode): Promise<Array<Snode>> {
    for (let i = 0; i < 4; i++) {
      if (this.paths.length < 1) await this.buildPaths();
      const usable = exclude ? this.paths.filter(p => !p.some(n => n.ed25519 === exclude.ed25519)) : this.paths;
      const p = sample(usable);
      if (p) return p;
      // every path contains the node we need to exclude; rebuild
      this.paths = [];
    }
    throw new Error('no onion path available');
  }

  private handlePathError(path: Array<Snode>, err: OnionPathError) {
    this.stats.failures++;
    if (err.nodeNotFound) {
      this.dropSnode(err.nodeNotFound, 'next node not found');
      return;
    }
    const guard = path[0].ed25519;
    const c = (this.pathFailures.get(guard) ?? 0) + 1;
    this.pathFailures.set(guard, c);
    for (const n of path.slice(1)) this.snodeFailed(n.ed25519, 'path failure');
    if (c >= PATH_FAILURE_THRESHOLD) {
      this.pathFailures.delete(guard);
      this.dropSnode(guard, 'path failure threshold reached');
    }
  }

  private handleTransportError(path: Array<Snode>) {
    this.stats.failures++;
    const guard = path[0].ed25519;
    const c = (this.pathFailures.get(guard) ?? 0) + 1;
    this.pathFailures.set(guard, c);
    if (c >= PATH_FAILURE_THRESHOLD) {
      this.pathFailures.delete(guard);
      this.dropSnode(guard, 'guard unreachable');
    }
  }

  // ---------------------------------------------------------------------- snode RPC

  /** One onion request to `target` (no retries). Throws OnionPathError / SnodeError. */
  async snodeRpcOnce(target: Snode, method: string, params: unknown, timeoutMs = RPC_TIMEOUT) {
    const path = await this.getPath(target);
    const { payload, key } = await buildSnodeOnion(path, target, { method, params });
    this.stats.onionRequests++;
    let res;
    try {
      res = await this.transport.onion(path[0], payload, timeoutMs);
    } catch (e) {
      this.handleTransportError(path);
      throw e;
    }
    try {
      return await parseSnodeOnionResponse(res.status, res.body, key);
    } catch (e) {
      if (e instanceof OnionPathError) this.handlePathError(path, e);
      throw e;
    }
  }

  /** Runs a `batch`/`sequence` request on a snode and returns per-subrequest results. */
  async batchOnce(
    target: Snode,
    requests: Array<{ method: string; params: unknown }>,
    method: 'batch' | 'sequence' = 'batch',
    timeoutMs = RPC_TIMEOUT
  ): Promise<Array<BatchResult>> {
    const r = await this.snodeRpcOnce(target, method, { requests }, timeoutMs);
    if (r.status !== 200) throw new SnodeError(r.status, r.body);
    const parsed = JSON.parse(r.body);
    if (!Array.isArray(parsed?.results) || !parsed.results.length) {
      throw new SnodeError(r.status, 'batch returned no results');
    }
    const results = parsed.results as Array<BatchResult>;
    for (const row of results) this.noteNetworkTime(row?.body?.t);
    return results;
  }

  async randomSnode(exclude: Array<string> = []): Promise<Snode> {
    await this.ensurePool();
    const ex = new Set(exclude);
    const n = sample(this.pool.filter(s => !ex.has(s.ed25519)));
    if (!n) throw new Error('snode pool is empty');
    return n;
  }

  /** Makes sure we know the network time before signing anything. */
  async syncTime(): Promise<void> {
    if (this.timeSynced) return;
    let lastErr: unknown;
    for (let i = 0; i < 4; i++) {
      const n = await this.randomSnode();
      try {
        const r = await this.snodeRpcOnce(n, 'info', {});
        if (r.status === 200) {
          const j = JSON.parse(r.body);
          this.noteNetworkTime(j.timestamp ?? j.t);
          if (this.timeSynced) return;
        }
      } catch (e) {
        lastErr = e;
        if (!(e instanceof OnionPathError) && !(e instanceof TransportError)) this.snodeFailed(n.ed25519, 'info failed');
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('could not reach the Session network');
  }

  // ---------------------------------------------------------------------- swarms

  async getSwarm(pubkey: string, refresh = false): Promise<Array<Snode>> {
    await this.ensurePool();
    const cached = (this.swarms.get(pubkey) ?? []).map(e => this.snodeByEd(e)).filter(Boolean) as Array<Snode>;
    if (!refresh && cached.length >= 3) return cached;
    let lastErr: unknown;
    const tried: Array<string> = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      const target = await this.randomSnode(tried);
      tried.push(target.ed25519);
      try {
        const [res] = await this.batchOnce(target, [
          {
            method: 'get_swarm',
            params: {
              pubkey,
              params: { active_only: true, fields: { public_ip: true, storage_port: true, pubkey_x25519: true, pubkey_ed25519: true } },
            },
          },
        ]);
        if (res.code !== 200) throw new SnodeError(res.code, JSON.stringify(res.body));
        const snodes = ((res.body.snodes as Array<unknown>) ?? []).map(x => parseSnode(x as never)).filter(Boolean) as Array<Snode>;
        if (!snodes.length) throw new Error('empty swarm');
        // make sure we know these nodes (they are all in the pool normally)
        for (const s of snodes) if (!this.snodeByEd(s.ed25519)) this.pool.push(s);
        this.swarms.set(pubkey, shuffle(snodes).map(s => s.ed25519));
        this.changed();
        return shuffle(snodes);
      } catch (e) {
        lastErr = e;
        if (e instanceof SnodeError) this.snodeFailed(target.ed25519, `get_swarm: ${e.status}`);
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('failed to fetch swarm');
  }

  private updateSwarmFrom421(pubkey: string, body: unknown, failedEd: string) {
    try {
      const j = typeof body === 'string' ? JSON.parse(body) : body;
      const snodes = ((j?.snodes as Array<unknown>) ?? []).map(x => parseSnode(x as never)).filter(Boolean) as Array<Snode>;
      if (snodes.length) {
        for (const s of snodes) if (!this.snodeByEd(s.ed25519)) this.pool.push(s);
        this.swarms.set(pubkey, snodes.map(s => s.ed25519));
        this.changed();
        return;
      }
    } catch {
      /* fallthrough */
    }
    this.swarms.set(pubkey, (this.swarms.get(pubkey) ?? []).filter(e => e !== failedEd));
    this.changed();
  }

  /**
   * Sends a batch of sub-requests (built lazily so signatures use fresh timestamps) to a member of
   * `pubkey`'s swarm, trying other members on failure and following 421 (wrong swarm) redirects.
   */
  async swarmBatch(
    pubkey: string,
    build: (node: Snode) => Array<{ method: string; params: unknown }>,
    opts: { attempts?: number; timeoutMs?: number; preferred?: Snode; method?: 'batch' | 'sequence' } = {}
  ): Promise<{ node: Snode; results: Array<BatchResult> }> {
    const attempts = opts.attempts ?? 4;
    const tried = new Set<string>();
    let lastErr: unknown;
    for (let i = 0; i < attempts; i++) {
      let swarm = await this.getSwarm(pubkey);
      let candidates = swarm.filter(s => !tried.has(s.ed25519));
      if (!candidates.length) {
        swarm = await this.getSwarm(pubkey, true);
        candidates = swarm.filter(s => !tried.has(s.ed25519));
        if (!candidates.length) candidates = swarm;
      }
      const node =
        i === 0 && opts.preferred && candidates.some(c => c.ed25519 === opts.preferred!.ed25519)
          ? opts.preferred
          : (sample(candidates) as Snode);
      tried.add(node.ed25519);
      try {
        const results = await this.batchOnce(node, build(node), opts.method ?? 'batch', opts.timeoutMs);
        const wrong = results.find(r => r.code === 421);
        if (wrong) {
          this.updateSwarmFrom421(pubkey, wrong.body, node.ed25519);
          lastErr = new SnodeError(421, 'wrong swarm');
          continue;
        }
        if (results.some(r => r.code === 406 || r.code === 425)) {
          this.timeSynced = false;
          throw new ClockOutOfSyncError();
        }
        return { node, results };
      } catch (e) {
        lastErr = e;
        if (e instanceof ClockOutOfSyncError) {
          await this.syncTime().catch(() => undefined);
          continue;
        }
        if (e instanceof SnodeError) {
          if (e.status === 421) {
            this.updateSwarmFrom421(pubkey, e.body, node.ed25519);
          } else if (e.status === 406 || e.status === 425) {
            this.timeSynced = false;
            await this.syncTime().catch(() => undefined);
          } else {
            this.snodeFailed(node.ed25519, `status ${e.status}`);
          }
        } else if (!(e instanceof OnionPathError) && !(e instanceof TransportError)) {
          this.snodeFailed(node.ed25519, (e as Error).message);
        }
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('swarm request failed');
  }

  // ---------------------------------------------------------------------- servers (file server, SOGS)

  async serverRequestOnce(server: ServerDest, req: V4Request, timeoutMs = 30000): Promise<ServerOnionResult> {
    const path = await this.getPath();
    const { payload, key } = await buildServerOnion(path, server, req);
    this.stats.onionRequests++;
    let res;
    try {
      res = await this.transport.onion(path[0], payload, timeoutMs);
    } catch (e) {
      this.handleTransportError(path);
      throw e;
    }
    try {
      return await parseServerOnionResponse(res.status, res.body, key);
    } catch (e) {
      if (e instanceof OnionPathError) this.handlePathError(path, e);
      throw e;
    }
  }

  async serverRequest(
    server: ServerDest,
    req: V4Request,
    opts: { timeoutMs?: number; attempts?: number; retryServerErrors?: boolean } = {}
  ): Promise<ServerOnionResult> {
    const attempts = opts.attempts ?? 3;
    let lastErr: unknown;
    for (let i = 0; i < attempts; i++) {
      try {
        const r = await this.serverRequestOnce(server, req, opts.timeoutMs);
        // 5xx from the destination may be transient; 4xx are final
        if (r.code >= 500 && i < attempts - 1 && opts.retryServerErrors !== false) {
          lastErr = new Error(`server returned ${r.code}`);
          continue;
        }
        return r;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error('server request failed');
  }
}
