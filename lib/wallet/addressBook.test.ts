import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const STORAGE_KEY = "handsoff.addressBook.v1";
const ALICE = { address: "GALICE", label: "Alice" };
const BOB = { address: "GBOB", label: "Bob" };

// Address checksums are covered by the schema tests.
vi.mock("@/lib/validation/schemas", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/validation/schemas")>()),
  isValidStellarAddress: (address: string) => address.startsWith("G"),
}));

type AddressBook = typeof import("./addressBook");
let book: AddressBook;

const store = (entries: unknown) => localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));

beforeEach(async () => {
  localStorage.clear();
  // The cache is module state, so each test gets a fresh module.
  vi.resetModules();
  book = await import("./addressBook");
});

afterEach(() => vi.restoreAllMocks());

describe("address book cache", () => {
  it("reads storage once for consecutive lookups", () => {
    store([ALICE]);
    const getItem = vi.spyOn(Storage.prototype, "getItem");

    expect(book.loadAddressBook()).toEqual([ALICE]);
    expect(book.loadAddressBook()).toEqual([ALICE]);
    expect(getItem).toHaveBeenCalledTimes(1);
  });

  it("also caches an empty address book", () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem");

    expect(book.loadAddressBook()).toEqual([]);
    expect(book.loadAddressBook()).toEqual([]);
    expect(getItem).toHaveBeenCalledTimes(1);
  });

  it("returns saved and removed entries on the next lookup", () => {
    store([ALICE]);
    expect(book.saveAddress(book.loadAddressBook(), BOB).ok).toBe(true);
    expect(book.loadAddressBook()).toEqual([ALICE, BOB]);

    book.removeAddress(book.loadAddressBook(), ALICE.address);
    expect(book.loadAddressBook()).toEqual([BOB]);
  });

  it.each([STORAGE_KEY, null])("re-reads after a storage event with key %s", (key) => {
    store([ALICE]);
    book.loadAddressBook();
    store([BOB]);

    window.dispatchEvent(new StorageEvent("storage", { key }));
    expect(book.loadAddressBook()).toEqual([BOB]);
  });

  it("ignores storage events for other keys", () => {
    book.loadAddressBook();
    const getItem = vi.spyOn(Storage.prototype, "getItem");

    window.dispatchEvent(new StorageEvent("storage", { key: "synapse-theme" }));
    book.loadAddressBook();
    expect(getItem).not.toHaveBeenCalled();
  });

  it("does not let callers mutate the cache", () => {
    store([ALICE]);
    const entries = book.loadAddressBook();
    entries[0]!.label = "Mallory";
    entries.pop();

    expect(book.loadAddressBook()).toEqual([ALICE]);
  });

  it("keeps returning the stored entries when a write fails", () => {
    store([ALICE]);
    const entries = book.loadAddressBook();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });

    book.saveAddress(entries, BOB);
    expect(book.loadAddressBook()).toEqual([ALICE]);
  });

  it("returns [] for corrupt data and retries after blocked storage", () => {
    store([ALICE]);
    vi.spyOn(Storage.prototype, "getItem").mockImplementationOnce(() => {
      throw new Error("SecurityError");
    });
    expect(book.loadAddressBook()).toEqual([]);
    expect(book.loadAddressBook()).toEqual([ALICE]);

    localStorage.setItem(STORAGE_KEY, "{not json");
    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
    expect(book.loadAddressBook()).toEqual([]);
  });
});
