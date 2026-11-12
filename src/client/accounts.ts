// Several accounts in one browser, and duress passwords. How passwords and accounts are stored is in
// core/vault.ts: each account is its own space of the vault, opened by its own app password, and
// nothing on disk shows how many accounts or passwords there are.
//
// Duress passwords belong to an account and are listed (encrypted) in that account only:
//  - "delete chats": unlocking with it deletes all chats of the account, here and in its swarm, then
//    opens it as usual. The password then turns into a normal password and the list is removed, so
//    nothing shows afterwards that a duress password existed or was used.
//  - "decoy": opens a separate space with its own, real Session account and made-up chats, which are
//    stored exactly like real ones and never sent. The decoy does not know about the real account.
//
// The account sidebar lists the accounts that have been open together (client/session.ts). Each
// account keeps that list in its own space, encrypted like everything else.
import { generateMnemonic, seedFromMnemonic } from '../core/mnemonic';
import { randomBytes, toHex } from '../core/bytes';
import { TransportError, type Transport } from '../core/net/types';
import { KeyKind, Vault, WrongPasswordError } from '../core/vault';
import { NoAccountError, SessionClient, type ClientHooks } from './client';
import type { Settings } from './types';

/** the record of an account that lists its duress passwords (only written while there are some) */
const DURESS_KEY = 'duress';

export type WipeEntry = { id: string; kind: 'wipe'; slotId: string; createdAt: number };
export type DecoyEntry = { id: string; kind: 'decoy'; slotId: string; createdAt: number; key: Uint8Array; accountId: string; name: string };
export type DuressEntry = WipeEntry | DecoyEntry;

/** For working on a decoy account from the real one: it can never send anything. */
const OFFLINE: Transport = {
  seed: () => Promise.reject(new TransportError('offline')),
  onion: () => Promise.reject(new TransportError('offline')),
  probe: () => Promise.reject(new TransportError('offline')),
};

const newId = () => toHex(randomBytes(16));

/**
 * Opens the account that a password unlocked. With a duress "delete chats" password, all chats are
 * deleted first.
 */
export async function openAccount(vault: Vault, transport: Transport, hooks: ClientHooks = {}): Promise<SessionClient> {
  let client: SessionClient;
  try {
    client = await SessionClient.load(vault, transport, hooks);
  } catch (e) {
    if (e instanceof NoAccountError) {
      // the password of an account that was removed from this browser
      await vault.removeOwnPassword().catch(() => undefined);
      vault.lock();
      throw new WrongPasswordError();
    }
    throw e;
  }
  if (vault.kind === KeyKind.WipeChats) await duressWipe(client);
  return client;
}

/** What a duress "delete chats" password does before the account opens. */
export async function duressWipe(client: SessionClient) {
  await client.wipeAllChats();
  const own = client.vault.slot;
  for (const e of await listDuress(client)) if (e.slotId !== own) await removeEntryData(client, e);
  await client.vault.delete(DURESS_KEY);
  // nor which other accounts there are
  await deleteAccountList(client);
  await client.vault.convertToAccount();
}

export async function listDuress(client: SessionClient): Promise<Array<DuressEntry>> {
  return (await client.vault.getJSON<Array<DuressEntry>>(DURESS_KEY)) ?? [];
}

async function saveDuress(client: SessionClient, entries: Array<DuressEntry>) {
  if (entries.length) await client.vault.putJSON(DURESS_KEY, entries);
  else await client.vault.delete(DURESS_KEY);
}

/** A password that deletes all chats of this account, then opens it. */
export async function addWipePassword(client: SessionClient, password: string): Promise<WipeEntry> {
  const slotId = await client.vault.addPassword(password, KeyKind.WipeChats);
  const entry: WipeEntry = { id: newId(), kind: 'wipe', slotId, createdAt: Date.now() };
  await saveDuress(client, [...(await listDuress(client)), entry]);
  return entry;
}

/** A password that opens a new decoy account (a real Session account of its own) named `name`. */
export async function addDecoy(client: SessionClient, password: string, name: string): Promise<DecoyEntry> {
  const space = client.vault.newSpace();
  try {
    const seed = seedFromMnemonic(generateMnemonic());
    const decoy = await SessionClient.createAccount(space, OFFLINE, seed, { displayName: name.trim(), restoring: false });
    seed.fill(0);
    // it should look like this account: same appearance and preferences
    decoy.updateSettings({ ...client.settings, hideMessageRequests: false });
    await decoy.flush();
    let slotId: string;
    try {
      // last, so that a password never opens an incomplete account
      slotId = await space.addPassword(password, KeyKind.Account);
    } catch (e) {
      await space.deleteMany(decoy.recordKeys());
      decoy.discard();
      throw e;
    }
    const entry: DecoyEntry = {
      id: newId(),
      kind: 'decoy',
      slotId,
      createdAt: Date.now(),
      key: space.exportKey(),
      accountId: decoy.sessionId,
      name: decoy.account.displayName,
    };
    await saveDuress(client, [...(await listDuress(client)), entry]);
    await decoy.lock();
    return entry;
  } finally {
    if (!space.isLocked) space.lock();
  }
}

/** The decoy account, to add or change its chats. Not started: it sends nothing. Lock it when done. */
export async function openDecoy(client: SessionClient, entryId: string): Promise<SessionClient> {
  const e = (await listDuress(client)).find(x => x.id === entryId);
  if (!e || e.kind !== 'decoy') throw new Error('This decoy account does not exist any more');
  return SessionClient.load(client.vault.openSpace(e.key), OFFLINE);
}

export async function removeDuress(client: SessionClient, entryId: string): Promise<void> {
  const entries = await listDuress(client);
  const e = entries.find(x => x.id === entryId);
  if (!e) return;
  await removeEntryData(client, e);
  await saveDuress(client, entries.filter(x => x.id !== entryId));
}

/** Forgets the password, and for a decoy everything stored for its account. */
async function removeEntryData(client: SessionClient, e: DuressEntry) {
  await client.vault.removePassword(e.slotId);
  if (e.kind !== 'decoy') return;
  const space = client.vault.openSpace(e.key);
  try {
    const decoy = await SessionClient.load(space, OFFLINE);
    await space.deleteMany(decoy.recordKeys());
    decoy.discard();
  } catch (err) {
    if (!(err instanceof NoAccountError)) throw err;
  } finally {
    if (!space.isLocked) space.lock();
  }
}

/** Keeps the decoy accounts looking like this one when its appearance changes. */
export async function syncDecoySettings(client: SessionClient, patch: Partial<Settings>): Promise<void> {
  for (const e of await listDuress(client)) {
    if (e.kind !== 'decoy') continue;
    const space = client.vault.openSpace(e.key);
    try {
      const s = await space.getJSON<Settings>('settings');
      if (s) await space.putJSON('settings', { ...s, ...patch });
    } finally {
      space.lock();
    }
  }
}

/**
 * Removes this account (and its duress passwords and decoy accounts) from this browser; other
 * accounts stay. When nothing is left, the whole vault is removed.
 */
export async function removeAccountFromBrowser(client: SessionClient): Promise<void> {
  await client.stop();
  for (const e of await listDuress(client)) await removeEntryData(client, e);
  await deleteAccountList(client);
  const vault = client.vault;
  await vault.deleteMany([...client.recordKeys(), DURESS_KEY]);
  await vault.removeOwnPassword();
  client.discard();
  await vault.destroyIfEmpty();
}

// ------------------------------------------------------------------------------- the account list

/**
 * An account listed in the sidebar of another one. An account lists only those that were open
 * together with it, never what another account lists, so a list does not tell about accounts it
 * was never open with (a decoy cannot learn about its real account through a third one).
 */
export type ListedAccount = {
  id: string;
  name: string;
  /** when the account was created: the order of the sidebar */
  createdAt: number;
  /** when this entry was written */
  updatedAt: number;
  /** its profile picture (the file server URL), when it has one */
  avatar?: string;
};

export type AccountList = {
  accounts: Array<ListedAccount>;
  /** whose profile pictures are copied here (Account ID -> picture URL), to show them while locked */
  avatars: Record<string, string>;
};

const LIST_KEY = 'accounts';
export const listedAvatarKey = (id: string) => `accounts-avatar:${id}`;

export async function readAccountList(client: SessionClient): Promise<AccountList> {
  const l = await client.vault.getJSON<Partial<AccountList>>(LIST_KEY);
  return { accounts: l?.accounts ?? [], avatars: l?.avatars ?? {} };
}

export async function writeAccountList(client: SessionClient, list: AccountList): Promise<void> {
  if (list.accounts.length) await client.vault.putJSON(LIST_KEY, list);
  else await client.vault.delete(LIST_KEY);
}

/** Forgets the list and the copied profile pictures. */
export async function deleteAccountList(client: SessionClient): Promise<void> {
  const l = await readAccountList(client);
  for (const id of new Set([...Object.keys(l.avatars), ...l.accounts.map(a => a.id)])) await client.vault.delete(listedAvatarKey(id));
  await client.vault.delete(LIST_KEY);
}
