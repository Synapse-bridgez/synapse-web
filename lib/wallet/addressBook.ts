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

function readEntries(): AddressBookEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is AddressBookEntry =>
        entry != null &&
        typeof entry.label === "string" &&
        typeof entry.address === "string",
    );
  } catch {
    return [];
  }
}

function writeEntries(entries: AddressBookEntry[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

export function saveAddressBookEntry(input: {
  label: string;
  address: string;
}): SaveAddressBookResult {
  const label = input.label.trim();
  const address = input.address.trim();
  if (!label) {
    return { ok: false, error: { message: "Label is required." } };
  }
  if (!address) {
    return { ok: false, error: { message: "Address is required." } };
  }

  const key = normaliseLabel(label);
  const entries = readEntries();
  const existingIndex = entries.findIndex(
    (entry) => normaliseLabel(entry.label) === key,
  );

  const entry: AddressBookEntry = { label, address };
  if (existingIndex >= 0) {
    entries[existingIndex] = entry;
  } else {
    entries.push(entry);
  }
  writeEntries(entries);
  return { ok: true, entry };
}

export function findAddressBookEntryByLabel(
  label: string,
): AddressBookEntry | undefined {
  const key = normaliseLabel(label);
  if (!key) return undefined;
  return readEntries().find(
    (entry) => normaliseLabel(entry.label) === key,
  );
}

export function getAddressBookEntries(): AddressBookEntry[] {
  return readEntries();
}
