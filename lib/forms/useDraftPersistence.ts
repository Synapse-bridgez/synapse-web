import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Draft persistence for in-progress admin forms.
 *
 * Auto-saves form input to storage as the user types (debounced), restores it
 * on return, exposes a "restored draft" indicator plus a discard option, and
 * clears the draft automatically on successful submission.
 *
 * Only public addresses/parameters are ever persisted here — no private key
 * material or other sensitive values are involved in these admin forms.
 */

export interface DraftPersistenceOptions<T> {
  /** Storage key, unique per form. */
  key: string;
  /** Current form values to persist. */
  values: T;
  /** Debounce window in ms before writing to storage. Defaults to 500. */
  debounceMs?: number;
  /** Stale drafts older than this are discarded. Defaults to 24h. */
  maxAgeMs?: number;
  /** Alias of `maxAgeMs`. */
  ttl?: number;
  /** Storage backend. Defaults to localStorage. */
  storage?: Storage;
  /** Set to false to disable persistence (e.g. while submitting). */
  enabled?: boolean;
}

export interface DraftPersistenceResult<T> {
  /** The restored draft, or null when none was found. */
  restoredDraft: T | null;
  /** True when a valid draft was restored and not yet discarded. */
  hasRestoredDraft: boolean;
  /** Discard the restored draft and remove it from storage. */
  discardDraft: () => void;
  /** Clear the persisted draft (call on successful submission). */
  clearDraft: () => void;
  /** Alias of `restoredDraft`. */
  draft: T | null;
  /** Alias of `hasRestoredDraft`. */
  restored: boolean;
  /** Explicitly persist `next` (debounced), for forms that are not driven by `values`. */
  save: (next: T) => void;
  /** Alias of `discardDraft`. */
  discard: () => void;
  /** Alias of `clearDraft`. */
  clear: () => void;
  /** Last persist failure (quota exceeded, storage disabled); cleared on the next successful save. */
  saveError: Error | null;
}

interface StoredDraft<T> {
  values: T;
  savedAt: number;
}

const DEFAULT_DEBOUNCE_MS = 500;
const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function getStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

interface StoredDraftMeta<T> {
  values: T;
  savedAt: number;
}

/** Read a stored draft together with the timestamp it was saved at, or null. */
function readStoredDraft<T>(
  storage: Storage | null,
  key: string,
  maxAgeMs: number
): StoredDraftMeta<T> | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft<T>;
    if (!parsed || typeof parsed.savedAt !== "number") {
      storage.removeItem(key);
      return null;
    }
    if (Date.now() - parsed.savedAt > maxAgeMs) {
      storage.removeItem(key);
      return null;
    }
    return { values: parsed.values, savedAt: parsed.savedAt };
  } catch {
    return null;
  }
}

/**
 * True when a draft holds no user input yet — null/undefined, a blank string,
 * an empty array, or an object whose every field is itself empty. Used to tell
 * "no in-memory draft" apart from a draft the user has actually typed into.
 */
function isEmptyDraft(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") {
    const values = Object.values(value as Record<string, unknown>);
    return values.length === 0 || values.every(isEmptyDraft);
  }
  return false;
}

/**
 * The timestamp to treat an in-memory draft as having at mount. An empty draft
 * has no timestamp (0); a non-empty one is treated as freshly typed (now), so a
 * stored draft only supersedes it when saved after this moment.
 */
function mountSavedAt(value: unknown): number {
  return isEmptyDraft(value) ? 0 : Date.now();
}

export function useDraftPersistence<T>({
  key,
  values,
  debounceMs = DEFAULT_DEBOUNCE_MS,
  maxAgeMs: maxAgeOption,
  ttl,
  storage,
  enabled = true,
}: DraftPersistenceOptions<T>): DraftPersistenceResult<T> {
  const maxAgeMs = maxAgeOption ?? ttl ?? DEFAULT_MAX_AGE_MS;
  const resolvedStorage = getStorage(storage);

  const [restoredDraft, setRestoredDraft] = useState<T | null>(() => {
    const stored = readStoredDraft<T>(resolvedStorage, key, maxAgeMs);
    if (!stored) return null;
    // Hydrate only when there is no in-memory draft, or the stored one is newer
    // than the in-memory draft (which is treated as freshly typed at mount).
    if (isEmptyDraft(values)) return stored.values;
    if (stored.savedAt > mountSavedAt(values)) return stored.values;
    return null;
  });

  const hasRestoredDraft = restoredDraft !== null;
  const [saveError, setSaveError] = useState<Error | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  // Serialized hydration-time values; writes start only once they differ (user change).
  const initialSnapshotRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);

  const schedulePersist = useCallback(() => {
    if (!resolvedStorage) {
      // Storage unavailable: surface the failure and keep the in-memory draft.
      setSaveError((prev) => prev ?? new Error("Draft storage is unavailable"));
      return;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      try {
        const payload: StoredDraft<T> = { values: valuesRef.current, savedAt: Date.now() };
        resolvedStorage.setItem(key, JSON.stringify(payload));
        setSaveError(null);
      } catch (err) {
        // Persistence is best-effort, but the failure must be visible to callers.
        // The in-memory draft is intentionally left untouched so nothing is lost.
        setSaveError(err instanceof Error ? err : new Error(String(err)));
      }
    }, debounceMs);
  }, [key, debounceMs, resolvedStorage]);

  // Debounced persistence as the user types.
  useEffect(() => {
    const snapshot = JSON.stringify(values);
    initialSnapshotRef.current ??= snapshot;
    if (snapshot !== initialSnapshotRef.current) dirtyRef.current = true;
    if (enabled && dirtyRef.current) schedulePersist();
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [values, enabled, schedulePersist]);

  const save = useCallback(
    (next: T) => {
      valuesRef.current = next;
      schedulePersist();
    },
    [schedulePersist]
  );

  const discardDraft = useCallback(() => {
    setRestoredDraft(null);
    if (resolvedStorage) {
      try {
        resolvedStorage.removeItem(key);
      } catch {
        // ignore
      }
    }
  }, [key, resolvedStorage]);

  const clearDraft = useCallback(() => {
    setRestoredDraft(null);
    if (timerRef.current) clearTimeout(timerRef.current);
    if (resolvedStorage) {
      try {
        resolvedStorage.removeItem(key);
      } catch {
        // ignore
      }
    }
    // A successful submission clears the draft; any prior write error is stale.
    setSaveError(null);
  }, [key, resolvedStorage]);

  return {
    restoredDraft,
    hasRestoredDraft,
    discardDraft,
    clearDraft,
    draft: restoredDraft,
    restored: hasRestoredDraft,
    save,
    discard: discardDraft,
    clear: clearDraft,
    saveError,
  };
}

export default useDraftPersistence;
