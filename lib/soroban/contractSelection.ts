export type ContractSelectionResult<T> =
  | { status: "found"; contract: T }
  | { status: "missing"; storedId: string }
  | { status: "none"; contract: T | undefined };

export interface SelectableContract {
  id: string;
}

/**
 * Validate a contract id before it is committed as the active selection.
 *
 * A valid contract id is a 56-character StrKey starting with `C`. Empty and
 * whitespace-only input are treated as invalid.
 */
export function isValidContractId(id: string | null | undefined): boolean {
  if (typeof id !== "string") return false;
  const trimmed = id.trim();
  if (trimmed.length === 0) return false;
  return /^C[A-Z2-7]{55}$/.test(trimmed);
}

export type ContractSelectionUpdateResult<T> =
  | { status: "selected"; contract: T }
  | { status: "invalid"; id: string; error: string };

/**
 * Attempt to commit a new active contract selection. On an invalid id the
 * previous selection is preserved and a typed failure is returned so the
 * caller can surface an error state.
 */
export function selectContract<T extends SelectableContract>(
  id: string | null | undefined,
  contracts: readonly T[],
  previous: T | undefined,
): ContractSelectionUpdateResult<T> {
  const raw = typeof id === "string" ? id : "";
  if (!isValidContractId(raw)) {
    return {
      status: "invalid",
      id: raw,
      error: "Invalid contract id: expected a 56-character StrKey starting with C.",
    };
  }

  const trimmed = raw.trim();
  const match = contracts.find((contract) => contract.id === trimmed);
  if (match) {
    return { status: "selected", contract: match };
  }

  // Valid format but not present in the fetched list: keep the previous
  // selection and report the failure rather than committing an unknown id.
  return {
    status: "invalid",
    id: trimmed,
    error: `Contract ${trimmed} was not found in the available contracts.`,
  };
}

/**
 * Resolve which contract should be selected given the persisted id and the
 * freshly fetched list of contracts.
 *
 * - `found`: the stored id exists in the list.
 * - `missing`: a stored id was provided but is not present in the list. The
 *   caller must surface an explicit "not found" state instead of silently
 *   selecting a different contract.
 * - `none`: no stored id at all; falling back to the first contract is fine.
 */
export function resolveSelectedContractFromStoredId<T extends SelectableContract>(
  storedId: string | null | undefined,
  contracts: readonly T[],
): ContractSelectionResult<T> {
  if (!storedId) {
    return { status: "none", contract: contracts[0] };
  }

  const match = contracts.find((contract) => contract.id === storedId);
  if (match) {
    return { status: "found", contract: match };
  }

  return { status: "missing", storedId };
}

export function resolveContractSelectionFromFetchedList(
  contracts: DeployedContract[],
  storedId: string | undefined,
): ContractSelectionResult {
  if (!storedId) return { status: "none" };
  const contract = contracts.find((c) => c.id === storedId);
  if (!contract) return { status: "unknown", id: storedId };
  return { status: "selected", contract };
}