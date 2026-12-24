export interface AddressBookEntry {
  label: string;
  address: string;
}

export type SaveAddressBookResult =
  | { ok: true; entry: AddressBookEntry }
  | { ok: false; error: { message: string } };

const STORAGE_KEY = "stellar.addressBook.v1";

/**
 * Normalises a label for storage and lookup: trims surrounding whitespace and
 * case-folds so labels differing only by case resolve to the same entry.
 */
export function normaliseLabel(label: string): string {
  return label.trim().toLowerCase();
}

function isEntry(value: unknown): value is AddressBookEntry {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v.address === "string" && typeof v.label === "string";
}

// Parsed copy of the stored address book, or null when storage must be read.
// This module is the only writer of STORAGE_KEY in this tab; writes from other
// tabs arrive as `storage` events, which drop the copy.
let cache: AddressBookEntry[] | null = null;
let listening = false;

function handleStorageEvent(event: StorageEvent): void {
  // A null key means the whole store was cleared.
  if (event.key === null || event.key === STORAGE_KEY) cache = null;
}

/** Copied in and out, so callers cannot mutate the cached entries. */
function copyEntries(entries: AddressBookEntry[]): AddressBookEntry[] {
  return entries.map((entry) => ({ ...entry }));
}

function parseEntries(raw: string | null): AddressBookEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
  } catch {
    return [];
  }
}

/** The cached entries, falling back to storage when there is no valid copy. */
function readEntries(): AddressBookEntry[] {
  if (cache) return cache;
  if (!listening) {
    window.addEventListener("storage", handleStorageEvent);
    listening = true;
  }
  cache = parseEntries(window.localStorage.getItem(STORAGE_KEY));
  return cache;
}

/** Read the persisted address book. Returns [] on missing/corrupt data. */
export function loadAddressBook(): AddressBookEntry[] {
  if (typeof window === "undefined") return [];
  try {
    return copyEntries(readEntries());
  } catch {
    // Storage is blocked. Nothing is cached, so the next call retries.
    return [];
  }
}

function writeEntries(entries: AddressBookEntry[]): void {
  if (typeof window === "undefined") return;
  // Dropped first: if the write fails, reads must reflect what is stored.
  cache = null;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Storage may be unavailable (private mode / quota); fail silently.
  }
}

export type SaveAddressResult =
  { ok: true; entries: AddressBookEntry[] } | { ok: false; error: string };

/**
 * Add or update an entry. Addresses are unique; saving an existing address
 * updates its label. Returns a typed result instead of throwing so callers
 * can surface validation errors in the UI.
 */
export function saveAddress(
  entries: AddressBookEntry[],
  entry: AddressBookEntry
): SaveAddressResult {
  const address = typeof entry.address === "string" ? entry.address.trim() : "";
  if (!isValidAddress(address)) {
    return { ok: false, error: "Invalid Stellar address (checksum failed)" };
  }

  const rawLabel = typeof entry.label === "string" ? entry.label.trim() : "";
  if (!rawLabel) {
    return { ok: false, error: "Label cannot be empty" };
  }
  if (!address) {
    return { ok: false, error: { message: "Address is required." } };
  }

  const key = normaliseLabel(label);
  const entries = readEntries();
  const existingIndex = entries.findIndex(
    (entry) => normaliseLabel(entry.label) === key,
  );

/** Remove an entry by address. */
export function removeAddress(entries: AddressBookEntry[], address: string): AddressBookEntry[] {
  const next = entries.filter((e) => e.address !== address);
  persist(next);
  return next;
}

/**
 * Case-insensitive match against label or address prefix, used to drive the
 * autocomplete dropdown. Empty query returns the full list.
 */
export function matchAddresses(entries: AddressBookEntry[], query: string): AddressBookEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return entries;
  return entries.filter(
    (e) => e.label.toLowerCase().includes(q) || e.address.toLowerCase().startsWith(q)
  );
}

export function getAddressBookEntries(): AddressBookEntry[] {
  return readEntries();
}
