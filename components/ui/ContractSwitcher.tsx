"use client";

import { useMemo, useState } from "react";
import { selectContract } from "../../lib/soroban/contractSelection";
import { enqueueToast } from "../../lib/toast/toastQueue";
import { resolveSelectedContract } from "../../lib/soroban/contractSelection";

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
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : `Failed to load contract ${id}. Selection reverted.`;
      setError(message);
      enqueueToast({ type: "error", message });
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
          aria-label="Select a contract"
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

  return (
    <div className="contract-switcher-wrapper">
      <select
        className="contract-switcher"
        aria-label="Select a contract"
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
