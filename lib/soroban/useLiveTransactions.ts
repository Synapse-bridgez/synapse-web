"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { scValToNative } from "@stellar/stellar-sdk";
import { useSoroban, useSorobanEvents } from "./SorobanProvider";
import { simulateContractCall, stringArg } from "./contract";
import {
  mergeTransactionEvents,
  nativeToTransaction,
  PLACEHOLDER_MARKER,
} from "./transactionMerge";
import { useWallet } from "@/lib/wallet/WalletProvider";
import { toast } from "@/lib/toast/toastQueue";
import { increment } from "@/lib/telemetry/metrics";
import { getCachedTransactions } from "@/lib/storage/txCache";
import type { Transaction } from "@/lib/types";

const RPC_URL = process.env.NEXT_PUBLIC_SOROBAN_RPC_URL ?? "https://soroban-testnet.stellar.org";
const RATE_LIMIT_PATTERN = /rate.?limit|429|too many requests/i;
const RATE_LIMIT_TOAST_WINDOW_MS = 30_000;

export interface UseLiveTransactionsOptions {
  /** Polling interval in milliseconds. Defaults to 5000. */
  intervalMs?: number;
  /** Maximum number of transactions to keep in state. Defaults to 25. */
  limit?: number;
  /** Whether polling is enabled. Defaults to true. */
  enabled?: boolean;
}

export interface UseLiveTransactionsResult {
  transactions: LiveTransaction[];
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
}

/**
 * Polls the Soroban RPC for recent transactions on a fixed interval.
 *
 * Polling is paused while the browser tab is hidden (`document.visibilityState
 * === "hidden"`) and resumes automatically when the tab becomes visible again.
 * The last known transactions are preserved across pause/resume cycles.
 */
export interface LiveTransactionsResult {
  transactions: Transaction[];
  /** Set when a fetch failed and polling was halted; null while healthy. */
  fetchError: string | null;
  /** Resets the error state and re-enables enrichment fetches. */
  resetError: () => void;
}

export function useLiveTransactions(): LiveTransactionsResult {
  const events = useSorobanEvents();
  const { contractId } = useSoroban();
  const { address } = useWallet();
  const [enriched, setEnriched] = useState<Record<string, Transaction>>({});
  const fetchedIds = useRef<Set<string>>(new Set());
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Clear enriched state, error and fetched tracker whenever contractId changes
  useEffect(() => {
    setEnriched({});
    fetchedIds.current.clear();
    setFetchError(null);
  }, [contractId]);

  const resetError = useCallback(() => {
    setFetchError(null);
    fetchedIds.current.clear();
  }, []);

  const baseline = useMemo(() => {
    const merged = mergeTransactionEvents(events);
    // Only treat cached entries as durable when persistence succeeded.
    // Entries flagged as unsaved are dropped so they are never surfaced as
    // confirmed data read back from storage.
    const cached = getCachedTransactions().filter((entry) => !entry.unsaved);
    if (cached.length === 0) return merged;
    const cachedById = new Map(cached.map((entry) => [entry.id, entry]));
    return merged.map((tx) => cachedById.get(tx.id) ?? tx);
  }, [events]);

  const fetchTransactions = useCallback(async () => {
    try {
      setLoading(true);
      const data = await withRateLimit(async () => {
        const res = await fetch("/api/soroban/transactions");
        if (!res.ok) {
          throw new Error(`Failed to fetch transactions: ${res.status}`);
        }
        return (await res.json()) as LiveTransaction[];
      });
      setTransactions(data.slice(0, limit));
      setError(null);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      const kind = RATE_LIMIT_PATTERN.test(error.message) ? "rate_limit" : undefined;
      increment("synapse_tx_fetch_failures_total", kind ? { kind } : undefined);
      setError(error);
    } finally {
      setLoading(false);
    }
  }, [limit]);

  fetchRef.current = fetchTransactions;

  const refresh = useCallback(async () => {
    await fetchRef.current();
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;

    let intervalId: ReturnType<typeof setInterval> | null = null;

    const startPolling = () => {
      if (intervalId !== null) return;
      intervalId = setInterval(() => {
        void fetchRef.current();
      }, intervalMs);
    };

    const stopPolling = () => {
      if (intervalId === null) return;
      clearInterval(intervalId);
      intervalId = null;
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopPolling();
      } else {
        void fetchRef.current();
        startPolling();
      }
    };

    if (document.hidden) {
      stopPolling();
    } else {
      startPolling();
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      stopPolling();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [intervalMs]);

  useEffect(() => {
    if (!address || !contractId || paused || fetchError) return;

    const toFetch = baseline.filter(
      (tx) => tx.asset === PLACEHOLDER_MARKER && !fetchedIds.current.has(tx.id)
    );
    if (toFetch.length === 0) return;

    for (const tx of toFetch) {
      fetchedIds.current.add(tx.id);
      simulateContractCall(RPC_URL, contractId, address, "get_transaction", [stringArg(tx.id)])
        .then((simulated) => {
          if (!simulated.result) return;
          const native = scValToNative(simulated.result.retval);
          setEnriched((prev) => ({ ...prev, [tx.id]: nativeToTransaction(tx.id, native, tx) }));
        })
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          const kind = RATE_LIMIT_PATTERN.test(message) ? "rate_limit" : undefined;
          increment("synapse_tx_fetch_failures_total", kind ? { kind } : undefined);
          setFetchError(message);
        });
    }
  }, [baseline, address, contractId, paused, pollDelay, fetchError]);

  const transactions = useMemo(() => baseline.map((tx) => enriched[tx.id] ?? tx), [baseline, enriched]);
  return { transactions, fetchError, resetError };
}
