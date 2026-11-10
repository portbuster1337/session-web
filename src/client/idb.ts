import type { VaultBackend, VaultHeader } from '../core/vault';

const DB_NAME = 'session-web';
const DB_VERSION = 1;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function tx(db: IDBDatabase, stores: Array<string>, mode: IDBTransactionMode) {
  const t = db.transaction(stores, mode, { durability: 'strict' } as IDBTransactionOptions);
  const done = new Promise<void>((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new Error('transaction aborted'));
  });
  return { t, done };
}

/** Only ever stores the vault header and opaque encrypted records. */
export class IdbBackend implements VaultBackend {
  private dbp: Promise<IDBDatabase> | null = null;

  private db(): Promise<IDBDatabase> {
    if (!this.dbp) {
      this.dbp = new Promise((resolve, reject) => {
        const open = indexedDB.open(DB_NAME, DB_VERSION);
        open.onupgradeneeded = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
          if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        };
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
        open.onblocked = () => reject(new Error('database is blocked by another tab'));
      });
    }
    return this.dbp;
  }

  async getHeader(): Promise<VaultHeader | null> {
    const db = await this.db();
    const { t } = tx(db, ['meta'], 'readonly');
    return ((await req(t.objectStore('meta').get('header'))) as VaultHeader | undefined) ?? null;
  }

  async putHeader(h: VaultHeader): Promise<void> {
    const db = await this.db();
    const { t, done } = tx(db, ['meta'], 'readwrite');
    t.objectStore('meta').put(h, 'header');
    await done;
  }

  async get(id: string): Promise<Uint8Array | undefined> {
    const db = await this.db();
    const { t } = tx(db, ['kv'], 'readonly');
    const v = (await req(t.objectStore('kv').get(id))) as ArrayBuffer | Uint8Array | undefined;
    if (!v) return undefined;
    return v instanceof Uint8Array ? v : new Uint8Array(v);
  }

  async put(id: string, value: Uint8Array): Promise<void> {
    await this.putMany([[id, value]]);
  }

  async putMany(entries: Array<[string, Uint8Array]>): Promise<void> {
    if (!entries.length) return;
    const db = await this.db();
    const { t, done } = tx(db, ['kv'], 'readwrite');
    const s = t.objectStore('kv');
    for (const [id, v] of entries) s.put(v.buffer.byteLength === v.length ? v.buffer : v.slice().buffer, id);
    await done;
  }

  async del(id: string): Promise<void> {
    const db = await this.db();
    const { t, done } = tx(db, ['kv'], 'readwrite');
    t.objectStore('kv').delete(id);
    await done;
  }

  async count(): Promise<number> {
    const db = await this.db();
    const { t } = tx(db, ['kv'], 'readonly');
    return req(t.objectStore('kv').count());
  }

  async dumpRaw(): Promise<Array<{ key: string; value: Uint8Array | string }>> {
    const db = await this.db();
    const out: Array<{ key: string; value: Uint8Array | string }> = [];
    const header = await this.getHeader();
    if (header) out.push({ key: '__header__', value: JSON.stringify(header) });
    const { t } = tx(db, ['kv'], 'readonly');
    const keys = (await req(t.objectStore('kv').getAllKeys())) as Array<string>;
    const vals = (await req(t.objectStore('kv').getAll())) as Array<ArrayBuffer>;
    keys.forEach((k, i) => out.push({ key: String(k), value: new Uint8Array(vals[i]) }));
    return out;
  }

  async destroy(): Promise<void> {
    if (this.dbp) {
      (await this.dbp).close();
      this.dbp = null;
    }
    await new Promise<void>((resolve, reject) => {
      const r = indexedDB.deleteDatabase(DB_NAME);
      r.onsuccess = () => resolve();
      r.onerror = () => reject(r.error);
      r.onblocked = () => resolve();
    });
  }
}
