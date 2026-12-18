import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SAVED_VIEW_FILTER_FIELDS,
  SAVED_VIEWS_SCHEMA_VERSION,
  sanitizeFilters,
  migrateSavedViews,
  getSavedViews,
  storeSavedViews,
  saveSavedView,
  createSavedViewId,
} from "./savedViews";

const KEY = "synapse-transactions-saved-views.v1";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("SAVED_VIEW_FILTER_FIELDS", () => {
  it("lists the supported filter fields in order", () => {
    expect(SAVED_VIEW_FILTER_FIELDS).toEqual(["status", "dateFrom", "dateTo", "search"]);
  });

  it("contains no duplicate entries", () => {
    expect(new Set(SAVED_VIEW_FILTER_FIELDS).size).toBe(SAVED_VIEW_FILTER_FIELDS.length);
  });

  it("contains only non-empty strings", () => {
    for (const field of SAVED_VIEW_FILTER_FIELDS) {
      expect(typeof field).toBe("string");
      expect(field.length).toBeGreaterThan(0);
    }
  });

  it("does not include unknown fields", () => {
    expect(SAVED_VIEW_FILTER_FIELDS).not.toContain("legacyField");
  });
});

describe("SAVED_VIEWS_SCHEMA_VERSION", () => {
  it("is a positive integer", () => {
    expect(Number.isInteger(SAVED_VIEWS_SCHEMA_VERSION)).toBe(true);
    expect(SAVED_VIEWS_SCHEMA_VERSION).toBeGreaterThan(0);
  });

  it("is written into the persisted payload", () => {
    storeSavedViews([{ id: "a", name: "A", filters: { status: "failed" } }]);
    const stored = JSON.parse(localStorage.getItem(KEY) as string);
    expect(stored.version).toBe(SAVED_VIEWS_SCHEMA_VERSION);
    expect(getSavedViews()).toEqual([{ id: "a", name: "A", filters: { status: "failed" } }]);
  });

  it("drops unknown filter fields and invalid views on migration", () => {
    const result = migrateSavedViews({
      version: 0,
      views: [
        { id: "a", name: "A", filters: { status: "ok", legacy: "x", search: 5 } },
        { id: 1, name: "bad" },
        null,
      ],
    });
    expect(result).toEqual([{ id: "a", name: "A", filters: { status: "ok" } }]);
  });

  it("returns an empty list for malformed payloads", () => {
    expect(migrateSavedViews(null)).toEqual([]);
    expect(migrateSavedViews({ views: "nope" })).toEqual([]);
    localStorage.setItem(KEY, "{not json");
    expect(getSavedViews()).toEqual([]);
  });
});

describe("sanitizeFilters", () => {
  it("keeps known string filters", () => {
    const input = { status: "ok", dateFrom: "2024-01-01", dateTo: "2024-02-01", search: "abc" };
    expect(sanitizeFilters(input)).toEqual(input);
  });

  it("drops unknown keys", () => {
    expect(sanitizeFilters({ status: "ok", legacy: "x" })).toEqual({ status: "ok" });
  });

  it("drops known keys with non-string values", () => {
    expect(sanitizeFilters({ status: 1, search: null, dateTo: "d" })).toEqual({ dateTo: "d" });
  });

  it("keeps empty-string values", () => {
    expect(sanitizeFilters({ search: "" })).toEqual({ search: "" });
  });

  it("returns an empty object for null, undefined and primitives", () => {
    expect(sanitizeFilters(null)).toEqual({});
    expect(sanitizeFilters(undefined)).toEqual({});
    expect(sanitizeFilters("status")).toEqual({});
    expect(sanitizeFilters(42)).toEqual({});
  });

  it("does not mutate the input", () => {
    const input = { status: "ok", legacy: "x" };
    sanitizeFilters(input);
    expect(input).toEqual({ status: "ok", legacy: "x" });
  });
});

describe("migrateSavedViews", () => {
  it("returns valid views unchanged", () => {
    const views = [{ id: "a", name: "A", filters: { status: "ok" } }];
    expect(migrateSavedViews({ version: 1, views })).toEqual(views);
  });

  it("drops unknown filter fields from views", () => {
    const result = migrateSavedViews({
      version: 0,
      views: [{ id: "a", name: "A", filters: { status: "ok", legacy: "x" } }],
    });
    expect(result).toEqual([{ id: "a", name: "A", filters: { status: "ok" } }]);
  });

  it("defaults missing filters to an empty object", () => {
    expect(migrateSavedViews({ views: [{ id: "a", name: "A" }] })).toEqual([
      { id: "a", name: "A", filters: {} },
    ]);
  });

  it("filters out malformed views", () => {
    const result = migrateSavedViews({
      views: [null, "x", { id: 1, name: "A" }, { id: "a" }, { id: "b", name: "B" }],
    });
    expect(result).toEqual([{ id: "b", name: "B", filters: {} }]);
  });

  it("migrates payloads regardless of version", () => {
    const views = [{ id: "a", name: "A", filters: {} }];
    expect(migrateSavedViews({ version: 999, views })).toEqual(views);
  });

  it("returns an empty array for non-object payloads", () => {
    expect(migrateSavedViews(null)).toEqual([]);
    expect(migrateSavedViews(undefined)).toEqual([]);
    expect(migrateSavedViews("x")).toEqual([]);
    expect(migrateSavedViews(5)).toEqual([]);
  });

  it("returns an empty array when views is not an array", () => {
    expect(migrateSavedViews({ views: "nope" })).toEqual([]);
    expect(migrateSavedViews({})).toEqual([]);
  });
});

describe("getSavedViews", () => {
  it("returns stored views", () => {
    const views = [{ id: "a", name: "A", filters: { status: "ok" } }];
    localStorage.setItem(KEY, JSON.stringify({ version: 1, views }));
    expect(getSavedViews()).toEqual(views);
  });

  it("returns an empty array when nothing is stored", () => {
    expect(getSavedViews()).toEqual([]);
  });

  it("returns an empty array for invalid JSON", () => {
    localStorage.setItem(KEY, "{not json");
    expect(getSavedViews()).toEqual([]);
  });

  it("does not throw on truncated JSON and clears the bad entry from storage", () => {
    localStorage.setItem(KEY, '{"version":1,"views":[{"id":"a","name":"A"');
    expect(() => getSavedViews()).not.toThrow();
    expect(getSavedViews()).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("drops entries missing required fields and rewrites storage", () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        version: 1,
        views: [
          { name: "No Id", filters: {} },
          { id: "b", filters: {} },
          { id: "c", name: "Valid", filters: { status: "ok" } },
        ],
      })
    );
    expect(getSavedViews()).toEqual([{ id: "c", name: "Valid", filters: { status: "ok" } }]);
    expect(JSON.parse(localStorage.getItem(KEY)!).views).toEqual([
      { id: "c", name: "Valid", filters: { status: "ok" } },
    ]);
  });

  it("round-trips valid saved views unchanged", () => {
    const views = [
      { id: "a", name: "A", filters: { status: "ok", search: "abc" } },
      { id: "b", name: "B", filters: { dateFrom: "2026-01-01", dateTo: "2026-02-01" } },
    ];
    storeSavedViews(views);
    expect(getSavedViews()).toEqual(views);
  });

  it("drops unknown filter fields from stored views", () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ version: 0, views: [{ id: "a", name: "A", filters: { old: "x" } }] })
    );
    expect(getSavedViews()).toEqual([{ id: "a", name: "A", filters: {} }]);
  });

  it("returns an empty array when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(getSavedViews()).toEqual([]);
  });

  it("returns an empty array when window is undefined (SSR)", () => {
    vi.stubGlobal("window", undefined);
    expect(getSavedViews()).toEqual([]);
  });

  it("reads storage only once across multiple renders", () => {
    const views = [{ id: "a", name: "A", filters: { status: "ok" } }];
    localStorage.setItem(KEY, JSON.stringify({ version: 1, views }));
    const getItem = vi.spyOn(Storage.prototype, "getItem");

    expect(getSavedViews()).toEqual(views);
    expect(getSavedViews()).toEqual(views);
    expect(getSavedViews()).toEqual(views);

    expect(getItem).toHaveBeenCalledTimes(1);
  });

  it("updates the in-memory copy on write without re-reading storage", () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem");

    storeSavedViews([{ id: "a", name: "A", filters: { status: "ok" } }]);
    expect(getSavedViews()).toEqual([
      { id: "a", name: "A", filters: { status: "ok" } },
    ]);

    storeSavedViews([{ id: "b", name: "B", filters: { search: "x" } }]);
    expect(getSavedViews()).toEqual([
      { id: "b", name: "B", filters: { search: "x" } },
    ]);

    expect(getItem).not.toHaveBeenCalled();
  });
});

describe("storeSavedViews", () => {
  it("persists views with the schema version", () => {
    storeSavedViews([{ id: "a", name: "A", filters: { status: "PENDING" } }]);
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({
      version: 1,
      views: [{ id: "a", name: "A", filters: { status: "PENDING" } }],
    });
  });

  it("drops unknown filter fields", () => {
    storeSavedViews([{ id: "a", name: "A", filters: { search: "x", bogus: "y" } as never }]);
    expect(JSON.parse(localStorage.getItem(KEY)!).views[0].filters).toEqual({ search: "x" });
  });

  it("stores an empty list", () => {
    storeSavedViews([]);
    expect(JSON.parse(localStorage.getItem(KEY)!).views).toEqual([]);
  });

  it("round-trips through getSavedViews", () => {
    const views = [{ id: "a", name: "A", filters: { dateFrom: "2026-01-01" } }];
    storeSavedViews(views);
    expect(getSavedViews()).toEqual(views);
  });

  it("generates unique ids", () => {
    const a = createSavedViewId();
    const b = createSavedViewId();
    expect(a).not.toBe(b);
    expect(typeof a).toBe("string");
  });
});

describe("saveSavedView", () => {
  it("persists a new view and returns it", () => {
    const result = saveSavedView({ name: "My View", filters: { status: "ok" } });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.view.name).toBe("My View");
      expect(result.view.filters).toEqual({ status: "ok" });
    }
    expect(getSavedViews()).toHaveLength(1);
  });

  it("treats names differing only by case as distinct (no silent overwrite)", () => {
    const first = saveSavedView({ name: "My View", filters: { status: "ok" } });
    const second = saveSavedView({ name: "my view", filters: { status: "failed" } });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);

    const stored = getSavedViews();
    expect(stored.map((v) => v.name)).toEqual(["My View", "my view"]);
    expect(stored).toHaveLength(2);
  });

  it("refuses an exact duplicate name with a typed error and keeps the original", () => {
    const first = saveSavedView({ name: "My View", filters: { status: "ok" } });
    const duplicate = saveSavedView({ name: "My View", filters: { status: "failed" } });

    expect(first.ok).toBe(true);
    expect(duplicate).toMatchObject({ ok: false, error: "duplicate-name" });
    if (first.ok && !duplicate.ok) {
      expect(duplicate.existingId).toBe(first.view.id);
    }

    const stored = getSavedViews();
    expect(stored).toHaveLength(1);
    expect(stored[0]!.filters).toEqual({ status: "ok" });
  });

  it("rejects an invalid (empty) name", () => {
    const result = saveSavedView({ name: "   ", filters: {} });
    expect(result).toEqual({ ok: false, error: "invalid-name" });
    expect(getSavedViews()).toEqual([]);
  });

  it("drops unknown filter fields on save", () => {
    saveSavedView({ name: "V", filters: { search: "x", bogus: "y" } as never });
    expect(getSavedViews()[0]!.filters).toEqual({ search: "x" });
  });
});

describe("createSavedViewId", () => {
  it("has the view-<time>-<random> format", () => {
    expect(createSavedViewId()).toMatch(/^view-[a-z0-9]+-[a-z0-9]{1,6}$/);
  });

  it("uses the current time", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    expect(createSavedViewId().split("-")[1]).toBe((1_000_000).toString(36));
  });

  it("produces distinct ids", () => {
    const ids = new Set(Array.from({ length: 50 }, createSavedViewId));
    expect(ids.size).toBe(50);
  });
});
