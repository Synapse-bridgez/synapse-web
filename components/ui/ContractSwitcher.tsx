"use client";

import { useMemo, useState } from "react";
import { selectContract } from "../../lib/soroban/contractSelection";
import { enqueueToast } from "../../lib/toast/toastQueue";
import { resolveSelectedContract } from "../../lib/soroban/contractSelection";
import { announce } from "../../lib/a11y/announce";

export interface ContractOption {
  id: string;
  name?: string;
}

export interface ContractSwitcherProps {
  contracts: readonly ContractOption[];
  storedId: string | null | undefined;
  onSelect: (id: string) => void;
}

export function ContractSwitcher({
  contracts,
  storedId,
  onSelect,
}: ContractSwitcherProps) {
  const selection = useMemo(
    () => resolveSelectedContract(storedId, contracts),
    [storedId, contracts],
  );

  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSelect = async (id: string) => {
    setPendingId(id);
    setError(null);
    try {
      const result = await selectContract(id, contracts);
      if (result && result.ok === false) {
        const message =
          result.error ?? `Invalid contract id ${id}. Selection reverted.`;
        setError(message);
        enqueueToast({ type: "error", message });
        return;
      }
      onSelect(id);
      const selected = contracts.find((contract) => contract.id === id);
      announce(`Selected contract ${selected?.name ?? id}`);
    } catch {
      enqueueToast({
        type: "error",
        message: `Failed to load contract ${id}. Selection reverted.`,
      });
    } finally {
      setPendingId(null);
    }
  };

  if (selection.status === "missing") {
    return (
      <div className="contract-switcher contract-switcher--missing" role="alert">
        <p>
          The previously selected contract <code>{selection.storedId}</code> could
          not be found.
        </p>
        <select
          aria-label="Select contract"
          value=""
          disabled={pendingId !== null}
          onChange={(event) => {
            void handleSelect(event.target.value);
          }}
        >
          <option value="" disabled>
            Select a contract
          </option>
          {contracts.map((contract) => (
            <option key={contract.id} value={contract.id}>
              {contract.name ?? contract.id}
            </option>
          ))}
        </select>
        {error ? (
          <p className="contract-switcher__error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  const selectedId = selection.contract?.id ?? "";
  const selectedName =
    selection.contract?.name ?? selection.contract?.id ?? "No contract selected";

  return (
    <select
      className="contract-switcher"
      aria-label={`Select contract (current: ${selectedName})`}
      aria-expanded={pendingId !== null}
      value={selectedId}
      disabled={pendingId !== null}
      onChange={(event) => {
        void handleSelect(event.target.value);
      }}
    >
      {selection.status === "none" && !selection.contract ? (
        <option value="" disabled>
          No contracts available
        </option>
      ) : null}
    </div>
  );
}
