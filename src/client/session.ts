// Several accounts open at once, like Telegram's: the account sidebar. Each account is opened with
// its own app password (core/vault.ts), the first time in a session; it then stays open (it keeps
// receiving messages and showing notifications) until everything is locked.
//
// Accounts that have been open together list each other, so the sidebar shows them while they are
// locked too. Each account keeps that list in its own space, encrypted like everything else
// (client/accounts.ts), so the database still does not show how many accounts there are. An account
// lists only those it was open with, never what they list. The decoy accounts of duress passwords
// are never listed with others or list them, and neither is an account set to stay separate
// (Settings → Security).
import { identityFromSeed } from '../core/keys';
import { seedFromMnemonic } from '../core/mnemonic';
import type { Transport } from '../core/net/types';
import { KeyKind, Vault, WrongPasswordError, type VaultBackend } from '../core/vault';
import {
  deleteAccountList,
  duressWipe,
  listDuress,
  listedAvatarKey,
  readAccountList,
  removeAccountFromBrowser,
  writeAccountList,
  type AccountList,
  type ListedAccount,
} from './accounts';
import { NoAccountError, SessionClient, type ClientHooks } from './client';
import type { Settings } from './types';

export type SessionDeps<T extends Transport> = {
  backend: () => VaultBackend;
  /** a transport for an account that is about to open */
  transport: () => T;
  /** once its settings are known, before it starts (its relays) */
  configure?: (t: T, client: SessionClient) => void;
  close?: (t: T) => void;
  hooks: () => ClientHooks;
  /** for a new vault (tests use fast parameters) */
  kdf?: { ops: number; mem: number };
  /** start the accounts that open (tests poll by hand) */
  start?: boolean;
};

/** An account of the sidebar: open (with its client), or listed by the open ones. */
export type AccountTile = { id: string; name: string; createdAt: number; avatar?: string; client: SessionClient | null };

export class AccountOpenError extends Error {
  constructor() {
    super('This account is already open here.');
  }
}

export class AccountListedError extends Error {
  constructor() {
    super('This account is already in this browser: choose it in the account list and enter its app password.');
  }
}

export class AccountSession<T extends Transport = Transport> {
  /** the open accounts, by Account ID */
  readonly clients = new Map<string, SessionClient>();
  activeId: string | null = null;
  /** the conversation that was open in each account, to show it again when switching back */
  readonly lastOpen = new Map<string, string | null>();
  /** changes with every change of the session (accounts opened, switched, listed) */
  version = 0;

  private transports = new Map<string, T>();
  private unsubscribe = new Map<string, () => void>();
  /** what the open accounts list (the newest entry of each) */
  private listed = new Map<string, ListedAccount>();
  /** open accounts that are listed with the others */
  private listable = new Set<string>();
  /** which open account has a copy of a listed account's profile picture */
  private pictures = new Map<string, SessionClient>();
  /** what was last listed of each open account (to see when that changes) */
  private seen = new Map<string, string>();
  private listeners = new Set<() => void>();
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  private syncing: Promise<void> = Promise.resolve();

  constructor(private readonly deps: SessionDeps<T>) {}

  get active(): SessionClient | null {
    return (this.activeId && this.clients.get(this.activeId)) || null;
  }

  transportOf(client: SessionClient): T | undefined {
    return this.transports.get(client.sessionId);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.version++;
    for (const l of this.listeners) l();
  }

  /** The sidebar: the open accounts and those they list, oldest first. */
  tiles(): Array<AccountTile> {
    const out = new Map<string, AccountTile>();
    for (const e of this.listed.values()) out.set(e.id, { id: e.id, name: e.name, createdAt: e.createdAt, avatar: e.avatar, client: null });
    for (const c of this.clients.values()) out.set(c.sessionId, { id: c.sessionId, name: c.account.displayName, createdAt: c.account.createdAt, avatar: pictureOf(c), client: c });
    return [...out.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  /** The copy of a listed (locked) account's profile picture. */
  async listedPicture(id: string): Promise<Uint8Array | undefined> {
    return this.pictures.get(id)?.vault.getBytes(listedAvatarKey(id));
  }

  /** Whether an account is listed with the others (false for decoys and accounts kept separate). */
  isListed(id: string): boolean {
    return this.listable.has(id);
  }

  switchTo(id: string) {
    if (!this.clients.has(id) || id === this.activeId) return;
    this.activeId = id;
    this.emit();
  }

  /**
   * Opens the account that `password` unlocks, and shows it. A duress "delete chats" password
   * deletes that account's chats first (as on the lock screen); an account that is open already is
   * just shown.
   */
  async open(password: string): Promise<SessionClient> {
    const vault = await Vault.unlock(this.deps.backend(), password);
    const t = this.deps.transport();
    let client: SessionClient;
    try {
      client = await SessionClient.load(vault, t, this.deps.hooks());
    } catch (e) {
      this.deps.close?.(t);
      if (e instanceof NoAccountError) {
        // the password of an account that was removed from this browser
        await vault.removeOwnPassword().catch(() => undefined);
        vault.lock();
        throw new WrongPasswordError();
      }
      vault.lock();
      throw e;
    }
    const open = this.clients.get(client.sessionId);
    if (open) {
      client.discard();
      this.deps.close?.(t);
      this.switchTo(open.sessionId);
      return open;
    }
    if (vault.kind === KeyKind.WipeChats) await duressWipe(client);
    await this.add(client, t);
    return client;
  }

  /**
   * A new account (`restoring: false`, named `name`) or one signed in to with its recovery
   * password, opened by its own app password, and shown. `settings`: how it starts out (e.g. like
   * the account it was added from).
   */
  async addNew(opts: { mnemonic: string; password: string; name?: string; restoring: boolean; settings?: Partial<Settings> }): Promise<SessionClient> {
    const seed = seedFromMnemonic(opts.mnemonic);
    try {
      const id = identityFromSeed(seed);
      const sessionId = id.sessionId;
      id.edSk.fill(0);
      id.xSk.fill(0);
      if (this.clients.has(sessionId)) throw new AccountOpenError();
      if (this.listed.has(sessionId)) throw new AccountListedError();
      const backend = this.deps.backend();
      const vault = (await Vault.exists(backend)) ? await Vault.addAccount(backend, opts.password) : await Vault.create(backend, opts.password, this.deps.kdf);
      const t = this.deps.transport();
      const client = await SessionClient.createAccount(vault, t, seed, { displayName: opts.restoring ? undefined : opts.name?.trim(), restoring: opts.restoring }, this.deps.hooks());
      if (opts.settings) client.updateSettings(opts.settings);
      await this.add(client, t);
      return client;
    } finally {
      seed.fill(0);
    }
  }

  /** An open account joins the session: it starts, is listed with the others and is shown. */
  async add(client: SessionClient, t: T) {
    const id = client.sessionId;
    this.clients.set(id, client);
    this.transports.set(id, t);
    this.deps.configure?.(t, client);
    if (this.deps.start !== false) client.start();
    this.unsubscribe.set(
      id,
      client.subscribe(() => {
        if (this.seen.get(id) !== listingOf(client)) this.syncSoon();
      })
    );
    this.activeId = id;
    // (the lists are only for the sidebar: the account is open either way)
    await this.sync().catch(e => client.log('warn', `account list: ${(e as Error).message}`));
    this.emit();
  }

  /** Takes a locked account off the lists of the open ones (it stays in this browser). */
  async removeFromList(id: string) {
    if (this.clients.has(id)) return;
    await this.sync([id]);
    this.emit();
  }

  /** Removes an open account from this browser; another open one is shown, if there is one. */
  async removeFromBrowser(client: SessionClient) {
    const id = client.sessionId;
    await this.syncing;
    this.unsubscribe.get(id)?.();
    this.unsubscribe.delete(id);
    this.clients.delete(id);
    this.seen.delete(id);
    const t = this.transports.get(id);
    this.transports.delete(id);
    await removeAccountFromBrowser(client);
    if (t) this.deps.close?.(t);
    this.lastOpen.delete(id);
    if (this.activeId === id) this.activeId = this.clients.keys().next().value ?? null;
    await this.sync([id]);
    this.emit();
  }

  /** Locks every open account (the page should reload after this, to clear memory). */
  async lockAll() {
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = null;
    await this.syncing;
    for (const [id, c] of this.clients) {
      this.unsubscribe.get(id)?.();
      await c.lock().catch(() => undefined);
    }
    for (const t of this.transports.values()) this.deps.close?.(t);
    this.clients.clear();
    this.transports.clear();
    this.unsubscribe.clear();
    this.listed.clear();
    this.listable.clear();
    this.pictures.clear();
    this.seen.clear();
    this.activeId = null;
    this.emit();
  }

  /** Saves what is not saved yet, of every open account. */
  async flushAll() {
    await Promise.all([...this.clients.values()].map(c => c.flush().catch(() => undefined)));
  }

  pollAll() {
    for (const c of this.clients.values()) c.pollNow();
  }

  private syncSoon() {
    if (this.syncTimer) return;
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null;
      void this.sync()
        .catch(() => undefined)
        .then(() => this.emit());
    }, 500);
  }

  /** Brings the lists of the open accounts up to date (one at a time); `remove`: off the lists. */
  sync(remove: Array<string> = []): Promise<void> {
    const run = this.syncing.then(() => this.syncLists(new Set(remove)));
    this.syncing = run.catch(() => undefined);
    return run;
  }

  private async syncLists(remove: Set<string>) {
    const open = [...this.clients.values()];
    // decoys of open accounts, and accounts kept separate, are not listed with the others
    const decoys = new Set<string>();
    for (const c of open) for (const e of await listDuress(c)) if (e.kind === 'decoy') decoys.add(e.accountId);
    const listable = open.filter(c => c.settings.listWithOtherAccounts !== false && !decoys.has(c.sessionId));
    const unlisted = open.filter(c => !listable.includes(c));
    const now = Date.now();
    const lists = new Map<string, AccountList>();
    for (const c of listable) lists.set(c.sessionId, await readAccountList(c));
    for (const c of unlisted) await deleteAccountList(c);
    const listed = new Map<string, ListedAccount>();
    const pictures = new Map<string, SessionClient>();
    for (const c of listable) {
      const old = lists.get(c.sessionId)!;
      const entries = new Map(old.accounts.map(e => [e.id, e]));
      // the accounts open with it now
      for (const o of listable) {
        if (o === c) continue;
        const want = entryOf(o, now);
        const cur = entries.get(o.sessionId);
        if (!cur || cur.name !== want.name || cur.createdAt !== want.createdAt || cur.avatar !== want.avatar) entries.set(o.sessionId, want);
      }
      for (const id of [c.sessionId, ...remove, ...unlisted.map(u => u.sessionId)]) entries.delete(id);
      const accounts = [...entries.values()].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
      const avatars = await this.copyPictures(c, accounts, old.avatars);
      const next: AccountList = { accounts, avatars };
      if (JSON.stringify(next) !== JSON.stringify(old)) await writeAccountList(c, next);
      for (const e of accounts) if (!listed.has(e.id) || e.updatedAt > listed.get(e.id)!.updatedAt) listed.set(e.id, e);
      for (const id of Object.keys(avatars)) pictures.set(id, c);
    }
    this.listed = listed;
    this.pictures = pictures;
    this.listable = new Set(listable.map(c => c.sessionId));
    for (const c of open) this.seen.set(c.sessionId, listingOf(c));
  }

  /** The profile pictures of the accounts `c` lists into its space, to show them while they are locked. */
  private async copyPictures(c: SessionClient, accounts: Array<ListedAccount>, have: Record<string, string>) {
    const out: Record<string, string> = {};
    for (const e of accounts) {
      if (!e.avatar) continue;
      if (have[e.id] === e.avatar) {
        out[e.id] = e.avatar;
        continue;
      }
      // a copy can only come from the account itself (an account never gets what others list)
      const bytes = await this.clients.get(e.id)?.getAvatarBytes('me');
      if (!bytes) {
        if (have[e.id]) out[e.id] = have[e.id];
        continue;
      }
      await c.vault.putBytes(listedAvatarKey(e.id), bytes);
      out[e.id] = e.avatar;
    }
    for (const id of Object.keys(have)) if (!out[id]) await c.vault.delete(listedAvatarKey(id));
    return out;
  }
}

/** an account's profile picture, when it has one */
function pictureOf(c: SessionClient): string | undefined {
  const a = c.account.avatar;
  return a?.state === 'ready' && a.url ? a.url : undefined;
}

function entryOf(c: SessionClient, now: number): ListedAccount {
  const e: ListedAccount = { id: c.sessionId, name: c.account.displayName, createdAt: c.account.createdAt, updatedAt: now };
  const avatar = pictureOf(c);
  if (avatar) e.avatar = avatar;
  return e;
}

/** what the lists show of an account */
const listingOf = (c: SessionClient) => `${c.account.displayName}\n${pictureOf(c) ?? ''}\n${c.settings.listWithOtherAccounts !== false}`;
