import type { Transaction } from "@/lib/types";

/**
 * Thin IndexedDB wrapper that persists observed transaction records keyed by
 * `tx_id`. This is the client-side "older than RPC retention" source: once an
 * event ages out of the RPC event window, the cached copy is what keeps the
 * Analytics tab and deep-history search useful across page reloads.
 *
 * The cache is bounded (issue #570): once the retention cap is exceeded the
 * least-recently-used records are evicted. Reads and writes both refresh an
 * entry's recency, and the entry just written is never the one evicted. When
 * IndexedDB is unavailable (private browsing, disabled storage, SSR) the cache
 * degrades gracefully to an in-memory-only store so callers never need to
 * branch on availability.
 */

const DB_NAME = "handsoff-tx-cache";
const DB_VERSION = 1;
const STORE_NAME = "transactions";
const INDEX_TIMESTAMP = "by_timestamp";
const CACHE_KEY = "handsoff-tx-cache";

/**
 * Module-level in-memory cache in front of storage. Populated on the first
 * read and kept in sync on writes so the stored blob is parsed once per
 * session instead of on every lookup. Cleared when another tab writes to the
 * cache key (via the `storage` event).
 */
const memoryCache = new Map<string, Transaction>();
let memoryCacheLoaded = false;
let memoryCacheKey: string | null = null;

function getCacheKey(): string | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage.getItem(CACHE_KEY) : null;
  } catch {
    return null;
  }
}

function invalidateMemoryCache(): void {
  memoryCache.clear();
  memoryCacheLoaded = false;
  memoryCacheKey = null;
}

function registerStorageListener(): void {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;
  window.addEventListener("storage", (event) => {
    if (event.key === null || event.key === CACHE_KEY) {
      invalidateMemoryCache();
    }
  });
}

registerStorageListener();

/**
 * Default retention cap; bounds storage growth. 5000 comfortably covers the
 * RPC event window (a few thousand ledgers) without letting an unbounded
 * long-running session accumulate every transaction it has ever seen.
 * Configurable per instance.
 */
export const DEFAULT_RETENTION_CAP = 5000;

export interface TxCacheOptions {
  /** Maximum number of records retained; least-recently-used are evicted first. */
  retentionCap?: number;
  /** Override the database name (useful for tests). */
  dbName?: string;
}

function isIndexedDBAvailable(): boolean {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/**
 * Normalizes an arbitrary transaction-like record into the persisted shape.
 * Records are keyed by `tx_id` (the Transaction `id`).
 */
export function normalizeTx(tx: Transaction): Transaction {
  return {
    id: tx.id,
    asset: tx.asset,
    amount: tx.amount,
    status: tx.status,
    timestamp: tx.timestamp,
    from: tx.from,
    to: tx.to,
    memo: tx.memo,
    callback_url: tx.callback_url,
    retries: tx.retries,
    created_at: tx.created_at,
  };
}

export class TxCache {
  private readonly retentionCap: number;
  private readonly dbName: string;
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  /** In-memory fallback used when IndexedDB is unavailable. */
  private memory = new Map<string, Transaction>();
  /**
   * Ids whose most recent persistence attempt failed. These entries are only
   * held in memory and must not be treated as durable by readers.
   */
  private unsaved = new Set<string>();
  /**
   * Monotonic recency clock. Higher values mean more recently used. Kept in
   * memory (not persisted) so the persisted shape stays unchanged; entries
   * without a recorded recency fall back to their `timestamp` for ordering.
   */
  private accessSeq = 0;
  private lastAccess = new Map<string, number>();

  constructor(options: TxCacheOptions = {}) {
    this.retentionCap = options.retentionCap ?? DEFAULT_RETENTION_CAP;
    this.dbName = options.dbName ?? DB_NAME;
  }

  /** True when the persistent IndexedDB backend is usable. */
  get isPersistent(): boolean {
    return isIndexedDBAvailable();
  }

  /** True when the entry's last write failed and it is memory-only. */
  isUnsaved(id: string): boolean {
    return this.unsaved.has(id);
  }

  /** Ids of all entries currently flagged as unsaved. */
  getUnsavedIds(): string[] {
    return Array.from(this.unsaved);
  }

  private touch(id: string): void {
    this.accessSeq += 1;
    this.lastAccess.set(id, this.accessSeq);
  }

  /** Recency rank for an entry; falls back to its timestamp when unknown. */
  private recency(id: string, fallbackTimestamp: number): number {
    return this.lastAccess.get(id) ?? fallbackTimestamp;
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (!isIndexedDBAvailable()) return Promise.resolve(null);
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      let request: IDBOpenDBRequest;
      try {
        request = indexedDB.open(this.dbName, DB_VERSION);
      } catch {
        resolve(null);
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex(INDEX_TIMESTAMP, "timestamp", { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    });

    return this.dbPromise;
  }

  /** Persists a batch of observed transactions, evicting LRU beyond the cap. */
  async putMany(txs: Transaction[]): Promise<void> {
    if (txs.length === 0) return;
    const normalized = txs.map(normalizeTx);

    // A write refreshes recency; the entry just written must never be evicted.
    for (const tx of normalized) this.touch(tx.id);

    const db = await this.openDb();
    if (!db) {
      for (const tx of normalized) {
        this.memory.set(tx.id, tx);
        memoryCache.set(tx.id, tx);
      }
      memoryCacheLoaded = true;
        this.unsaved.add(tx.id);
      }
      this.evictMemory();
      return;
    }

    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      for (const record of normalized) store.put(record);
      await transactionDone(tx);
      for (const record of normalized) memoryCache.set(record.id, record);
      memoryCacheLoaded = true;
      memoryCacheKey = getCacheKey();
    } catch (err) {
      // Fall back to memory if the write fails for any reason (e.g. quota).
      console.warn("txCache: write failed, using in-memory fallback", err);
      for (const record of normalized) {
        this.memory.set(record.id, record);
        memoryCache.set(record.id, record);
      }
      memoryCacheLoaded = true;
        this.unsaved.add(record.id);
      }
      this.evictMemory();
      return;
    }

    for (const record of normalized) this.unsaved.delete(record.id);

    // Eviction is best-effort: a failure here must not discard a successful write.
    try {
      await this.evictDb(db);
    } catch (err) {
      console.warn("txCache: eviction failed", err);
    }
  }

  /** Returns all cached transactions, newest first. Reading refreshes recency. */
  async getAll(): Promise<Transaction[]> {
    if (memoryCacheLoaded) {
      const records = Array.from(memoryCache.values()).sort((a, b) => b.timestamp - a.timestamp);
      for (const record of records) this.touch(record.id);
      return records;
    }

    const db = await this.openDb();
    if (!db) {
      const records = Array.from(this.memory.values()).sort((a, b) => b.timestamp - a.timestamp);
      for (const record of records) this.touch(record.id);
      return records;
    }
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const records = (await requestToPromise<Transaction[]>(store.getAll())).sort(
        (a, b) => b.timestamp - a.timestamp
      );
      memoryCache.clear();
      for (const record of records) {
        memoryCache.set(record.id, record);
        this.touch(record.id);
      }
      memoryCacheLoaded = true;
      memoryCacheKey = getCacheKey();
      return records;
    } catch {
      const records = Array.from(this.memory.values()).sort((a, b) => b.timestamp - a.timestamp);
      for (const record of records) this.touch(record.id);
      return records;
    }
  }

  /** Removes every cached record. */
  async clear(): Promise<void> {
    this.memory.clear();
    this.lastAccess.clear();
    invalidateMemoryCache();
    this.unsaved.clear();
    const db = await this.openDb();
    if (!db) return;
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      await transactionDone(tx);
    } catch {
      // Nothing else to do; memory is already cleared.
    }
  }

  private evictMemory(): void {
    if (this.memory.size <= this.retentionCap) return;
    const ordered = Array.from(this.memory.entries()).sort(
      ([aId, a], [bId, b]) => this.recency(aId, a.timestamp) - this.recency(bId, b.timestamp)
    );
    const excess = this.memory.size - this.retentionCap;
    for (let i = 0; i < excess; i++) {
      const [id] = ordered[i]!;
      this.memory.delete(id);
      memoryCache.delete(id);
      this.lastAccess.delete(id);
      this.unsaved.delete(id);
    }
  }

  private async evictDb(db: IDBDatabase): Promise<void> {
    const countTx = db.transaction(STORE_NAME, "readonly");
    const count = await requestToPromise<number>(countTx.objectStore(STORE_NAME).count());
    if (count <= this.retentionCap) return;

    // Determine the least-recently-used ids to drop. Reading here must not
    // refresh recency, so the raw records are fetched directly.
    const readTx = db.transaction(STORE_NAME, "readonly");
    const records = await requestToPromise<Transaction[]>(readTx.objectStore(STORE_NAME).getAll());
    const ordered = records.sort(
      (a, b) => this.recency(a.id, a.timestamp) - this.recency(b.id, b.timestamp)
    );
    const excess = records.length - this.retentionCap;
    const toEvict = ordered.slice(0, excess).map((record) => record.id);
    if (toEvict.length === 0) return;

    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    for (const id of toEvict) {
      store.delete(id);
      memoryCache.delete(id);
      this.lastAccess.delete(id);
      this.unsaved.delete(id);
    }
    await transactionDone(tx);
  }
}

/** Shared default cache instance used by the live transaction pipeline. */
export const txCache = new TxCache();
