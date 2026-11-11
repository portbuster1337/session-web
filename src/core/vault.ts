// Encrypted-at-rest storage. Nothing is written to disk in plaintext except the KDF parameters.
//
// One browser vault can hold several accounts ("spaces"), each opened by its own app password, plus
// duress passwords. Which password opens what is stored as a "key record" whose id is derived from
// the password, so the database does not show how many accounts or passwords there are:
//
//   KEK        = Argon2id13(app password, salt, ops, mem)            (salt + params: the header)
//   key record = id  BLAKE2b-128(KDF(KEK, 1, "swslot01"), "slot")
//                     XChaCha20-Poly1305(KDF(KEK, 2, "swslot01"), version || kind || masterKey)
//                     (same format and size as every other record)
//   masterKey  = random(32) per account
//   encKey     = KDF(masterKey, 1, "swvault1")   record encryption
//   idKey      = KDF(masterKey, 2, "swvault1")   record ids: BLAKE2b-128(idKey, logical key)
//   record     = nonce(24) || XChaCha20-Poly1305(encKey, AD=record id,
//                   type(1) || len(4, LE) || payload || zero padding to a size bucket)
//
// Record ids are keyed hashes so the database does not reveal contact Account IDs or anything else
// about its content; padding hides exact sizes. (Version 1 vaults kept one wrapped master key in
// the header; it is moved into a key record the first time the vault is unlocked.)
import { fromBase64, fromUtf8, randomBytes, toBase64, utf8 } from './bytes';
import { sodium } from './sodium';

export type VaultHeader = {
  v: 1 | 2;
  kdf: 'argon2id13';
  salt: string;
  ops: number;
  mem: number;
  /** version 1 only: the master key of the single account, wrapped with its password */
  wrapped?: string;
  createdAt: number;
};

/** What a password opens. */
export const KeyKind = {
  /** the account */
  Account: 1,
  /** duress: the account, after deleting all its chats */
  WipeChats: 2,
} as const;
export type KeyKind = (typeof KeyKind)[keyof typeof KeyKind];

export interface VaultBackend {
  getHeader(): Promise<VaultHeader | null>;
  putHeader(h: VaultHeader): Promise<void>;
  get(id: string): Promise<Uint8Array | undefined>;
  put(id: string, value: Uint8Array): Promise<void>;
  putMany(entries: Array<[string, Uint8Array]>): Promise<void>;
  del(id: string): Promise<void>;
  /** removes the vault entirely */
  destroy(): Promise<void>;
  /** number of stored records (for diagnostics) */
  count(): Promise<number>;
  /** raw dump for tests/audits: every stored record and header as stored on disk */
  dumpRaw?(): Promise<Array<{ key: string; value: Uint8Array | string }>>;
}

export class WrongPasswordError extends Error {
  constructor() {
    super('Incorrect password');
  }
}

export class PasswordInUseError extends Error {
  constructor() {
    super('This password is already used in this browser. Choose a different one.');
  }
}

export const DEFAULT_KDF = { ops: 3, mem: 128 * 1024 * 1024 };
const WRAP_AD = utf8('session-web vault v1');
const KDF_CTX = 'swvault1';
const SLOT_CTX = 'swslot01';
const TYPE_JSON = 1;
const TYPE_BYTES = 2;
const TYPE_KEY = 3;
const KEY_RECORD_VERSION = 1;

function deriveKek(password: string, salt: Uint8Array, ops: number, mem: number): Uint8Array {
  const s = sodium();
  if (!password) throw new Error('A password is required');
  return s.crypto_pwhash(32, utf8(password.normalize('NFKC')), salt, ops, mem, s.crypto_pwhash_ALG_ARGON2ID13);
}

function recordIdFrom(idKey: Uint8Array, key: string): string {
  const h = sodium().crypto_generichash(16, utf8(key), idKey);
  return toBase64(h).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/** where the key record of a password is, and the key it is encrypted with */
function keyRecordFor(kek: Uint8Array): { id: string; key: Uint8Array } {
  const s = sodium();
  const idKey = s.crypto_kdf_derive_from_key(32, 1, SLOT_CTX, kek);
  const key = s.crypto_kdf_derive_from_key(32, 2, SLOT_CTX, kek);
  const id = recordIdFrom(idKey, 'slot');
  idKey.fill(0);
  return { id, key };
}

function keyPayload(kind: KeyKind, masterKey: Uint8Array): Uint8Array {
  const p = new Uint8Array(2 + masterKey.length);
  p[0] = KEY_RECORD_VERSION;
  p[1] = kind;
  p.set(masterKey, 2);
  return p;
}

function bucketSize(n: number): number {
  const step = n < 65536 ? 256 : 4096;
  return Math.max(step, Math.ceil(n / step) * step);
}

function seal(key: Uint8Array, id: string, type: number, payload: Uint8Array): Uint8Array {
  const s = sodium();
  const total = bucketSize(5 + payload.length);
  const plain = new Uint8Array(total);
  plain[0] = type;
  new DataView(plain.buffer).setUint32(1, payload.length, true);
  plain.set(payload, 5);
  const nonce = randomBytes(24);
  const ct = s.crypto_aead_xchacha20poly1305_ietf_encrypt(plain, utf8(id), null, nonce, key);
  plain.fill(0);
  const out = new Uint8Array(24 + ct.length);
  out.set(nonce);
  out.set(ct, 24);
  return out;
}

function open(key: Uint8Array, id: string, blob: Uint8Array): { type: number; payload: Uint8Array } {
  const plain = sodium().crypto_aead_xchacha20poly1305_ietf_decrypt(null, blob.subarray(24), utf8(id), blob.subarray(0, 24), key);
  const type = plain[0];
  const len = new DataView(plain.buffer, plain.byteOffset).getUint32(1, true);
  const payload = plain.slice(5, 5 + len);
  plain.fill(0);
  return { type, payload };
}

function jsonReplacer(_k: string, v: unknown) {
  if (v instanceof Uint8Array) return { $b: toBase64(v) };
  return v;
}
function jsonReviver(_k: string, v: unknown) {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    if (typeof o.$b === 'string' && Object.keys(o).length === 1) return fromBase64(o.$b);
  }
  return v;
}

export class Vault {
  private encKey: Uint8Array;
  private idKey: Uint8Array;
  private masterKey: Uint8Array;
  private locked = false;
  /** the key record this space was opened with (null: opened directly with its key) */
  private slotId: string | null;
  /** what the password used to open it does */
  private openedAs: KeyKind;
  /** the key of that key record, kept only while it is a duress one (to turn it into a normal one) */
  private slotKey: Uint8Array | null;

  private constructor(
    private readonly backend: VaultBackend,
    masterKey: Uint8Array,
    private header: VaultHeader,
    slot: { id: string | null; kind: KeyKind; key?: Uint8Array | null }
  ) {
    const s = sodium();
    this.masterKey = masterKey;
    this.encKey = s.crypto_kdf_derive_from_key(32, 1, KDF_CTX, masterKey);
    this.idKey = s.crypto_kdf_derive_from_key(32, 2, KDF_CTX, masterKey);
    this.slotId = slot.id;
    this.openedAs = slot.kind;
    this.slotKey = slot.key ?? null;
  }

  /** what the password used to open this space does */
  get kind(): KeyKind {
    return this.openedAs;
  }

  /** the key record of the password this space was opened with */
  get slot(): string | null {
    return this.slotId;
  }

  static async exists(backend: VaultBackend): Promise<boolean> {
    return (await backend.getHeader()) !== null;
  }

  /** A new vault with a first account. */
  static async create(
    backend: VaultBackend,
    password: string,
    kdf: { ops: number; mem: number } = DEFAULT_KDF
  ): Promise<Vault> {
    if (await backend.getHeader()) throw new Error('A vault already exists on this device');
    const header: VaultHeader = {
      v: 2,
      kdf: 'argon2id13',
      salt: toBase64(randomBytes(sodium().crypto_pwhash_SALTBYTES)),
      ops: kdf.ops,
      mem: kdf.mem,
      createdAt: Date.now(),
    };
    await backend.putHeader(header);
    return Vault.addAccount(backend, password);
  }

  /** Another account in an existing vault, opened by its own password. */
  static async addAccount(backend: VaultBackend, password: string): Promise<Vault> {
    const header = await Vault.header(backend);
    const masterKey = randomBytes(32);
    const id = await Vault.writeKeyRecord(backend, header, password, KeyKind.Account, masterKey);
    return new Vault(backend, masterKey, header, { id, kind: KeyKind.Account });
  }

  private static async header(backend: VaultBackend): Promise<VaultHeader> {
    const header = await backend.getHeader();
    if (!header) throw new Error('No vault on this device');
    if ((header.v !== 1 && header.v !== 2) || header.kdf !== 'argon2id13') throw new Error('Unsupported vault format');
    return header;
  }

  private static kek(header: VaultHeader, password: string): Uint8Array {
    return deriveKek(password, fromBase64(header.salt), header.ops, header.mem);
  }

  /** the master key of a version 1 header, if `kek` opens it */
  private static openLegacy(header: VaultHeader, kek: Uint8Array): Uint8Array | null {
    if (!header.wrapped) return null;
    const blob = fromBase64(header.wrapped);
    try {
      return sodium().crypto_aead_xchacha20poly1305_ietf_decrypt(null, blob.subarray(24), WRAP_AD, blob.subarray(0, 24), kek);
    } catch {
      return null;
    }
  }

  /** Stores what `password` opens; refuses a password that already opens something. */
  private static async writeKeyRecord(backend: VaultBackend, header: VaultHeader, password: string, kind: KeyKind, masterKey: Uint8Array): Promise<string> {
    const kek = Vault.kek(header, password);
    const { id, key } = keyRecordFor(kek);
    const payload = keyPayload(kind, masterKey);
    try {
      if ((await backend.get(id)) || Vault.openLegacy(header, kek)) throw new PasswordInUseError();
      await backend.put(id, seal(key, id, TYPE_KEY, payload));
      return id;
    } finally {
      kek.fill(0);
      key.fill(0);
      payload.fill(0);
    }
  }

  static async unlock(backend: VaultBackend, password: string): Promise<Vault> {
    const header = await Vault.header(backend);
    const kek = Vault.kek(header, password);
    const { id, key } = keyRecordFor(kek);
    let keep = false;
    try {
      const blob = await backend.get(id);
      if (blob) {
        let rec: { type: number; payload: Uint8Array };
        try {
          rec = open(key, id, blob);
        } catch {
          throw new WrongPasswordError();
        }
        const p = rec.payload;
        if (rec.type !== TYPE_KEY || p[0] !== KEY_RECORD_VERSION || p.length !== 34) throw new WrongPasswordError();
        const kind = p[1] === KeyKind.WipeChats ? KeyKind.WipeChats : KeyKind.Account;
        const masterKey = p.slice(2);
        p.fill(0);
        keep = kind === KeyKind.WipeChats;
        return new Vault(backend, masterKey, header, { id, kind, key: keep ? key : null });
      }
      // version 1: the single password-wrapped key in the header becomes a key record
      const legacy = Vault.openLegacy(header, kek);
      if (!legacy) throw new WrongPasswordError();
      const payload = keyPayload(KeyKind.Account, legacy);
      await backend.put(id, seal(key, id, TYPE_KEY, payload));
      payload.fill(0);
      const upgraded: VaultHeader = { v: 2, kdf: header.kdf, salt: header.salt, ops: header.ops, mem: header.mem, createdAt: header.createdAt };
      await backend.putHeader(upgraded);
      return new Vault(backend, legacy, upgraded, { id, kind: KeyKind.Account });
    } finally {
      kek.fill(0);
      if (!keep) key.fill(0);
    }
  }

  /** Opens another space of the same vault with its key (the decoy accounts of duress passwords). */
  openSpace(masterKey: Uint8Array): Vault {
    this.assertUnlocked();
    return new Vault(this.backend, masterKey.slice(), this.header, { id: null, kind: KeyKind.Account });
  }

  /** A new, empty space in the same vault, not opened by any password yet. */
  newSpace(): Vault {
    return this.openSpace(randomBytes(32));
  }

  /** this space's key (to open it again later with openSpace) */
  exportKey(): Uint8Array {
    this.assertUnlocked();
    return this.masterKey.slice();
  }

  /** Lets `password` open this space (Account) or this space after deleting its chats (WipeChats). */
  async addPassword(password: string, kind: KeyKind): Promise<string> {
    this.assertUnlocked();
    return Vault.writeKeyRecord(this.backend, this.header, password, kind, this.masterKey);
  }

  /** Forgets a password (its key record). */
  async removePassword(slotId: string): Promise<void> {
    this.assertUnlocked();
    await this.backend.del(slotId);
  }

  /** Forgets the password this space was opened with. */
  async removeOwnPassword(): Promise<void> {
    this.assertUnlocked();
    if (this.slotId) await this.backend.del(this.slotId);
    this.slotId = null;
  }

  /**
   * After a duress password was used: it becomes a normal password of this account, so nothing
   * shows any more what it was (the key record is rewritten, same id and size).
   */
  async convertToAccount(): Promise<void> {
    this.assertUnlocked();
    if (this.openedAs === KeyKind.Account) return;
    if (!this.slotId || !this.slotKey) throw new Error('not opened with a password');
    const payload = keyPayload(KeyKind.Account, this.masterKey);
    try {
      await this.backend.put(this.slotId, seal(this.slotKey, this.slotId, TYPE_KEY, payload));
    } finally {
      payload.fill(0);
    }
    this.slotKey.fill(0);
    this.slotKey = null;
    this.openedAs = KeyKind.Account;
  }

  /** Replaces the password this space was opened with (records do not need re-encryption). */
  async changePassword(newPassword: string) {
    this.assertUnlocked();
    const id = await this.addPassword(newPassword, KeyKind.Account);
    if (this.slotId) await this.backend.del(this.slotId);
    this.slotId = id;
    this.slotKey?.fill(0);
    this.slotKey = null;
    this.openedAs = KeyKind.Account;
  }

  /** Whether `password` is the one this space was opened with. */
  async checkPassword(password: string): Promise<boolean> {
    this.assertUnlocked();
    if (!this.slotId) return false;
    const kek = Vault.kek(this.header, password);
    try {
      const { id, key } = keyRecordFor(kek);
      key.fill(0);
      return id === this.slotId;
    } finally {
      kek.fill(0);
    }
  }

  /** Deletes the given records of this space (e.g. all of it, when the account is removed). */
  async deleteMany(keys: Array<string>): Promise<void> {
    this.assertUnlocked();
    for (const k of keys) await this.backend.del(this.recordId(k));
  }

  private assertUnlocked() {
    if (this.locked) throw new Error('vault is locked');
  }

  recordId(key: string): string {
    this.assertUnlocked();
    return recordIdFrom(this.idKey, key);
  }

  private seal(id: string, type: number, payload: Uint8Array): Uint8Array {
    return seal(this.encKey, id, type, payload);
  }

  private open(id: string, blob: Uint8Array): { type: number; payload: Uint8Array } {
    return open(this.encKey, id, blob);
  }

  async getJSON<T>(key: string): Promise<T | undefined> {
    this.assertUnlocked();
    const id = this.recordId(key);
    const blob = await this.backend.get(id);
    if (!blob) return undefined;
    const { type, payload } = this.open(id, blob);
    if (type !== TYPE_JSON) throw new Error(`record ${key} is not JSON`);
    return JSON.parse(fromUtf8(payload), jsonReviver) as T;
  }

  async putJSON(key: string, value: unknown): Promise<void> {
    this.assertUnlocked();
    const id = this.recordId(key);
    await this.backend.put(id, this.seal(id, TYPE_JSON, utf8(JSON.stringify(value, jsonReplacer))));
  }

  async putManyJSON(entries: Array<[string, unknown]>): Promise<void> {
    this.assertUnlocked();
    const sealed: Array<[string, Uint8Array]> = entries.map(([key, value]) => {
      const id = this.recordId(key);
      return [id, this.seal(id, TYPE_JSON, utf8(JSON.stringify(value, jsonReplacer)))];
    });
    await this.backend.putMany(sealed);
  }

  async getBytes(key: string): Promise<Uint8Array | undefined> {
    this.assertUnlocked();
    const id = this.recordId(key);
    const blob = await this.backend.get(id);
    if (!blob) return undefined;
    const { type, payload } = this.open(id, blob);
    if (type !== TYPE_BYTES) throw new Error(`record ${key} is not binary`);
    return payload;
  }

  async putBytes(key: string, value: Uint8Array): Promise<void> {
    this.assertUnlocked();
    const id = this.recordId(key);
    await this.backend.put(id, this.seal(id, TYPE_BYTES, value));
  }

  async delete(key: string): Promise<void> {
    this.assertUnlocked();
    await this.backend.del(this.recordId(key));
  }

  /** Forget all key material held in memory. */
  lock() {
    this.masterKey.fill(0);
    this.encKey.fill(0);
    this.idKey.fill(0);
    this.slotKey?.fill(0);
    this.slotKey = null;
    this.locked = true;
  }

  /** Removes the vault from this browser if nothing is left in it (after its last account was removed). */
  async destroyIfEmpty(): Promise<boolean> {
    if ((await this.backend.count()) > 0) return false;
    await this.backend.destroy();
    return true;
  }

  get isLocked() {
    return this.locked;
  }

  get kdfParams() {
    return { ops: this.header.ops, mem: this.header.mem };
  }
}

/** In-memory backend (tests / diagnostics). */
export class MemoryBackend implements VaultBackend {
  header: VaultHeader | null = null;
  readonly data = new Map<string, Uint8Array>();
  async getHeader() {
    return this.header;
  }
  async putHeader(h: VaultHeader) {
    this.header = h;
  }
  async get(id: string) {
    return this.data.get(id);
  }
  async put(id: string, v: Uint8Array) {
    this.data.set(id, v);
  }
  async putMany(entries: Array<[string, Uint8Array]>) {
    for (const [k, v] of entries) this.data.set(k, v);
  }
  async del(id: string) {
    this.data.delete(id);
  }
  async destroy() {
    this.header = null;
    this.data.clear();
  }
  async count() {
    return this.data.size;
  }
  async dumpRaw() {
    const out: Array<{ key: string; value: Uint8Array | string }> = [];
    if (this.header) out.push({ key: '__header__', value: JSON.stringify(this.header) });
    for (const [key, value] of this.data) out.push({ key, value });
    return out;
  }
}
