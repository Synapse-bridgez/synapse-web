"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { scValToNative } from "@stellar/stellar-sdk";
import { getCachedContractAbi, simulateContractCall } from "./contract";
import { useSoroban } from "./SorobanProvider";
import { useWallet } from "@/lib/wallet/WalletProvider";
import { MOCK_CONTRACT_INFO } from "@/lib/mock-data";
import type { ContractInfo } from "@/lib/types";

const RPC_URL = process.env.NEXT_PUBLIC_SOROBAN_RPC_URL ?? "https://soroban-testnet.stellar.org";

/** Contract info plus the state of the lookup that produced it. */
export interface LiveContractInfo extends ContractInfo {
  /** Set when the health() or version() lookup rejected; null otherwise. */
  error: Error | null;
  /** Re-runs the lookup, clearing the current error. */
  refresh: () => void;
}

/**
 * Reads health() and version() from a real contract via read-only
 * simulation once a wallet is connected. Falls back to the mock baseline
 * (and stays there) when no contract is configured or no wallet is
 * connected.
 *
 * A rejected lookup is reported through `error` so callers can tell a failed
 * RPC call from a contract that simply returned no data.
 *
 * When contractId changes, previous live readings are wiped immediately
 * to prevent stale information from persisting into the newly selected contract.
 *
 * Resolved readings are cached per contract id so switching tabs back and
 * forth does not re-run the resolve path for an already-seen contract id.
 */
// In-hook cache keyed by contract id so remounts with the same id reuse the
// last resolved readings until an explicit refresh is requested.
const liveInfoCache = new Map<string, Partial<ContractInfo>>();

export function useLiveContractInfo(): LiveContractInfo {
  const { contractId } = useSoroban();
  const { address } = useWallet();
  const [live, setLive] = useState<Partial<ContractInfo>>(() =>
    contractId ? { ...(liveInfoCache.get(contractId) ?? {}) } : {}
  );
  const [error, setError] = useState<Error | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const lastKeyRef = useRef<string | null>(null);

  const refresh = useCallback(() => setRefreshToken((n) => n + 1), []);

  const fetchField = useCallback(
    async (method: "health" | "version"): Promise<string | undefined> => {
      if (!contractId || !address) return undefined;
      const value = await getCachedContractAbi(`${contractId}:${method}`, async () => {
        const simulated = await simulateContractCall(RPC_URL, contractId, address, method);
        if (!simulated.result) return undefined;
        const native = scValToNative(simulated.result.retval);
        return typeof native === "string" ? native : undefined;
      });
      return typeof value === "string" ? value : undefined;
    },
    [address, contractId]
  );

  useEffect(() => {
    const key = `${contractId ?? ""}:${address ?? ""}`;
    const isRefresh = lastKeyRef.current === key && refreshToken > 0;
    lastKeyRef.current = key;

    setError(null);

    if (!address || !contractId) {
      setLive({});
      return;
    }

    const cached = liveInfoCache.get(contractId);
    if (cached && !isRefresh) {
      setLive({ ...cached });
      return;
    }

    // Reset live data immediately when contractId or address changes
    setLive({});
    let cancelled = false;
    let failed = false;

    async function readField(method: "health" | "version") {
      try {
        const value = await fetchField(method);
        if (cancelled || typeof value !== "string") return;
        setLive((prev) => {
          const next = { ...prev, [method]: value };
          // A partial result must not be cached, or a remount would skip the
          // lookup and hide the failure.
          if (!failed) liveInfoCache.set(contractId!, next);
          return next;
        });
      } catch (err) {
        if (cancelled) return;
        failed = true;
        liveInfoCache.delete(contractId!);
        setError(err instanceof Error ? err : new Error(String(err)));
      }
    }

    readField("health");
    readField("version");

    return () => {
      cancelled = true;
    };
  }, [address, contractId, fetchField, refreshToken]);

  return {
    ...MOCK_CONTRACT_INFO,
    address: contractId ?? MOCK_CONTRACT_INFO.address,
    ...live,
    error,
    refresh,
  };
}
