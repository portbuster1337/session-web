// Encrypted-at-rest storage. Nothing is written to disk in plaintext except the KDF parameters and
// the password-wrapped master key.
//
//   KEK        = Argon2id13(app password, salt, ops, mem)
//   masterKey  = random(32), stored as XChaCha20-Poly1305(KEK, AD="session-web vault v1")
//   encKey     = KDF(masterKey, 1, "swvault1")   record encryption
//   idKey      = KDF(masterKey, 2, "swvault1")   record ids: BLAKE2b-128(idKey, logical key)
//   record     = nonce(24) || XChaCha20-Poly1305(encKey, AD=record id,
//                   type(1) || len(4, LE) || payload || zero padding to a size bucket)
//
// Record ids are keyed hashes so the database does not reveal contact Account IDs or anything else
// about its content; padding hides exact sizes.
import { fromBase64, fromUtf8, randomBytes, toBase64, utf8 } from './bytes';
import { sodium } from './sodium';

export type VaultHeader = {
  v: 1;
  kdf: 'argon2id13';
  salt: string;
  ops: number;
  mem: number;
  wrapped: string;
  createdAt: number;
};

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

export const DEFAULT_KDF = { ops: 3, mem: 128 * 1024 * 1024 };
const WRAP_AD = utf8('session-web vault v1');
const KDF_CTX = 'swvault1';
const TYPE_JSON = 1;
const TYPE_BYTES = 2;

function deriveKek(password: string, salt: Uint8Array, ops: number, mem: number): Uint8Array {
  const s = sodium();
  if (!password) throw new Error('A password is required');
  return s.crypto_pwhash(32, utf8(password.normalize('NFKC')), salt, ops, mem, s.crypto_pwhash_ALG_ARGON2ID13);
}

function bucketSize(n: number): number {
  const step = n < 65536 ? 256 : 4096;
  return Math.max(step, Math.ceil(n / step) * step);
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

  private constructor(
    private readonly backend: VaultBackend,
    masterKey: Uint8Array,
    private header: VaultHeader
  ) {
    const s = sodium();
    this.masterKey = masterKey;
    this.encKey = s.crypto_kdf_derive_from_key(32, 1, KDF_CTX, masterKey);
    this.idKey = s.crypto_kdf_derive_from_key(32, 2, KDF_CTX, masterKey);
  }

  static async exists(backend: VaultBackend): Promise<boolean> {
    return (await backend.getHeader()) !== null;
  }

  static async create(
    backend: VaultBackend,
    password: string,
    kdf: { ops: number; mem: number } = DEFAULT_KDF
  ): Promise<Vault> {
    const s = sodium();
    if (await backend.getHeader()) throw new Error('A vault already exists on this device');
    const salt = randomBytes(s.crypto_pwhash_SALTBYTES);
    const kek = deriveKek(password, salt, kdf.ops, kdf.mem);
    const masterKey = randomBytes(32);
    const nonce = randomBytes(24);
    const wrapped = s.crypto_aead_xchacha20poly1305_ietf_encrypt(masterKey, WRAP_AD, null, nonce, kek);
    kek.fill(0);
    const header: VaultHeader = {
      v: 1,
      kdf: 'argon2id13',
      salt: toBase64(salt),
      ops: kdf.ops,
      mem: kdf.mem,
      wrapped: toBase64(new Uint8Array([...nonce, ...wrapped])),
      createdAt: Date.now(),
    };
    await backend.putHeader(header);
    return new Vault(backend, masterKey, header);
  }

  static async unlock(backend: VaultBackend, password: string): Promise<Vault> {
    const s = sodium();
    const header = await backend.getHeader();
    if (!header) throw new Error('No vault on this device');
    if (header.v !== 1 || header.kdf !== 'argon2id13') throw new Error('Unsupported vault format');
    const kek = deriveKek(password, fromBase64(header.salt), header.ops, header.mem);
    const blob = fromBase64(header.wrapped);
    let masterKey: Uint8Array;
    try {
      masterKey = s.crypto_aead_xchacha20poly1305_ietf_decrypt(
        null,
        blob.subarray(24),
        WRAP_AD,
        blob.subarray(0, 24),
        kek
      );
    } catch {
      throw new WrongPasswordError();
    } finally {
      kek.fill(0);
    }
    return new Vault(backend, masterKey, header);
  }

  /** Re-wraps the master key under a new password (records do not need re-encryption). */
  async changePassword(newPassword: string, kdf: { ops: number; mem: number } = DEFAULT_KDF) {
    this.assertUnlocked();
    const s = sodium();
    const salt = randomBytes(s.crypto_pwhash_SALTBYTES);
    const kek = deriveKek(newPassword, salt, kdf.ops, kdf.mem);
    const nonce = randomBytes(24);
    const wrapped = s.crypto_aead_xchacha20poly1305_ietf_encrypt(this.masterKey, WRAP_AD, null, nonce, kek);
    kek.fill(0);
    this.header = {
      ...this.header,
      salt: toBase64(salt),
      ops: kdf.ops,
      mem: kdf.mem,
      wrapped: toBase64(new Uint8Array([...nonce, ...wrapped])),
    };
    await this.backend.putHeader(this.header);
  }

  /** Verifies a password against the stored header without changing state. */
  async checkPassword(password: string): Promise<boolean> {
    try {
      const v = await Vault.unlock(this.backend, password);
      v.lock();
      return true;
    } catch (e) {
      if (e instanceof WrongPasswordError) return false;
      throw e;
    }
  }

  private assertUnlocked() {
    if (this.locked) throw new Error('vault is locked');
  }

  recordId(key: string): string {
    this.assertUnlocked();
    const h = sodium().crypto_generichash(16, utf8(key), this.idKey);
    return toBase64(h).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  }

  private seal(id: string, type: number, payload: Uint8Array): Uint8Array {
    const s = sodium();
    const total = bucketSize(5 + payload.length);
    const plain = new Uint8Array(total);
    plain[0] = type;
    new DataView(plain.buffer).setUint32(1, payload.length, true);
    plain.set(payload, 5);
    const nonce = randomBytes(24);
    const ct = s.crypto_aead_xchacha20poly1305_ietf_encrypt(plain, utf8(id), null, nonce, this.encKey);
    plain.fill(0);
    const out = new Uint8Array(24 + ct.length);
    out.set(nonce);
    out.set(ct, 24);
    return out;
  }

  private open(id: string, blob: Uint8Array): { type: number; payload: Uint8Array } {
    const s = sodium();
    const plain = s.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null,
      blob.subarray(24),
      utf8(id),
      blob.subarray(0, 24),
      this.encKey
    );
    const type = plain[0];
    const len = new DataView(plain.buffer, plain.byteOffset).getUint32(1, true);
    return { type, payload: plain.slice(5, 5 + len) };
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
    this.locked = true;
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
