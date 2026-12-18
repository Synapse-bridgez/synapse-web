import { savedViewNameSchema } from "../validation/schemas";

const SAVED_VIEWS_KEY = "synapse-transactions-saved-views";

/**
 * Current schema version for persisted saved views. Bump this whenever the
 * shape of `SavedViewFilters` changes so older stored payloads can be
 * migrated (or gracefully dropped) on load.
 */
export const SAVED_VIEWS_SCHEMA_VERSION = 1;

/**
 * Filter fields a saved view may reference. Keep this list in sync with the
 * filters supported by TransactionsTab. Fields that no longer exist are
 * dropped during migration rather than breaking the whole view.
 */
export const SAVED_VIEW_FILTER_FIELDS = ["status", "dateFrom", "dateTo", "search"] as const;

export type SavedViewFilterField = (typeof SAVED_VIEW_FILTER_FIELDS)[number];

export type SavedViewFilters = Partial<Record<SavedViewFilterField, string>>;

export interface SavedView {
  id: string;
  name: string;
  filters: SavedViewFilters;
}

interface PersistedSavedViews {
  version: number;
  views: SavedView[];
}

/**
 * In-memory cache of the parsed saved views. `null` means "not loaded yet";
 * once populated it is the single source of truth and is updated on every
 * write so storage is only read once per session.
 */
let cachedSavedViews: SavedView[] | null = null;

function isKnownFilterField(field: string): field is SavedViewFilterField {
  return (SAVED_VIEW_FILTER_FIELDS as readonly string[]).includes(field);
}

/**
 * Drop any filter keys that are not part of the current schema. This is the
 * graceful-drop path for views that reference a filter field which no longer
 * exists.
 */
export function sanitizeFilters(input: unknown): SavedViewFilters {
  if (!input || typeof input !== "object") return {};
  const result: SavedViewFilters = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (isKnownFilterField(key) && typeof value === "string") {
      result[key] = value;
    }
  }
  return result;
}

function sanitizeView(input: unknown): SavedView | undefined {
  if (!input || typeof input !== "object") return undefined;
  const raw = input as Record<string, unknown>;
  const name = savedViewNameSchema.safeParse(raw.name);
  if (typeof raw.id !== "string" || !name.success) {
    return undefined;
  }
  return {
    id: raw.id,
    name: name.data,
    filters: sanitizeFilters(raw.filters),
  };
}

/**
 * Migrate a persisted payload of any known (or unknown) version into the
 * current schema. Unknown/older versions are normalized field-by-field so
 * future filter fields don't break existing stored views.
 */
export function migrateSavedViews(payload: unknown): SavedView[] {
  if (!payload || typeof payload !== "object") return [];
  const raw = payload as Record<string, unknown>;
  const views = Array.isArray(raw.views) ? raw.views : [];
  return views.map(sanitizeView).filter((view): view is SavedView => view !== undefined);
}

function removeInvalidStoredViews(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(SAVED_VIEWS_KEY);
  } catch {}
}

function readSavedViewsFromStorage(): SavedView[] {
  if (typeof window === "undefined") return [];
  let stored: string | null;
  try {
    stored = localStorage.getItem(SAVED_VIEWS_KEY);
  } catch {
    return [];
  }
  if (!stored) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    // Corrupted or hand-edited payload: drop it so it is not re-parsed on
    // every load and the tab does not crash during render.
    removeInvalidStoredViews();
    return [];
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    removeInvalidStoredViews();
    return [];
  }

  const raw = parsed as Record<string, unknown>;
  if (!Array.isArray(raw.views)) {
    removeInvalidStoredViews();
    return [];
  }

  const views = migrateSavedViews(parsed);
  if (views.length !== raw.views.length) {
    // Some entries did not match the expected shape; persist the filtered
    // list so the bad entries are not re-parsed on every load.
    try {
      const payload: PersistedSavedViews = {
        version: SAVED_VIEWS_SCHEMA_VERSION,
        views,
      };
      localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(payload));
    } catch {}
  }
  return views;
}

/**
 * Return the saved views, reading and parsing storage only on the first call.
 * Subsequent calls return the in-memory copy, which is kept in sync by
 * `storeSavedViews`.
 */
export function getSavedViews(): SavedView[] {
  if (cachedSavedViews === null) {
    cachedSavedViews = readSavedViewsFromStorage();
  }
  return cachedSavedViews;
}

export function storeSavedViews(views: SavedView[]): void {
  const sanitized = views.flatMap((view) => {
    const name = savedViewNameSchema.safeParse(view.name);
    if (!name.success) return [];
    return [{
      id: view.id,
      name: name.data,
      filters: sanitizeFilters(view.filters),
    }];
  });

  // Keep the in-memory copy authoritative so reads never hit storage again.
  cachedSavedViews = sanitized;

  if (typeof window === "undefined") return;
  try {
    const payload: PersistedSavedViews = {
      version: SAVED_VIEWS_SCHEMA_VERSION,
      views: views.flatMap((view) => {
        const name = savedViewNameSchema.safeParse(view.name);
        if (!name.success) return [];
        return [
          {
            id: view.id,
            name: name.data,
            filters: sanitizeFilters(view.filters),
          },
        ];
      }),
    };
    localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(payload));
  } catch {}
}

export type SavedViewSaveError = "invalid-name" | "duplicate-name";

export type SavedViewSaveResult =
  { ok: true; view: SavedView } | { ok: false; error: SavedViewSaveError; existingId?: string };

/**
 * Persist a new saved view without ever silently overwriting an existing one.
 *
 * Names are compared exactly (case-sensitive), so `My View` and `my view` are
 * treated as distinct names and both may coexist (issue #569). Saving a name
 * that already exists verbatim is refused with a typed `duplicate-name` error
 * rather than replacing the stored entry. The on-disk key/schema is unchanged,
 * so previously stored views keep loading.
 */
export function saveSavedView(input: {
  name: string;
  filters: SavedViewFilters;
}): SavedViewSaveResult {
  const name = savedViewNameSchema.safeParse(input.name);
  if (!name.success) {
    return { ok: false, error: "invalid-name" };
  }

  const views = getSavedViews();
  const existing = views.find((view) => view.name === name.data);
  if (existing) {
    return { ok: false, error: "duplicate-name", existingId: existing.id };
  }

  const view: SavedView = {
    id: createSavedViewId(),
    name: name.data,
    filters: sanitizeFilters(input.filters),
  };
  storeSavedViews([...views, view]);
  return { ok: true, view };
}

export function createSavedViewId(): string {
  return `view-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
