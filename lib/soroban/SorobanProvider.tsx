"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_RPC_URL,
  createSorobanEventPoller,
  type NormalizedSorobanEvent,
  type RpcHealth,
  type SorobanEventPoller,
} from "./events";
import {
  readSelectedContractFromStorage,
  writeSelectedContractToStorage,
  clearSelectedContractFromStorage,
  readContractsFromStorage,
  writeContractsToStorage,
  getDefaultContractId,
  type DeployedContract,
} from "./contractSelection";
import { logger } from "../telemetry";

export type RpcValidationErrorCode =
  "unreachable" | "wrong-protocol" | "passphrase-mismatch" | "invalid-response";

export interface RpcValidationResult {
  ok: boolean;
  code: RpcValidationErrorCode | null;
  message: string;
  networkPassphrase: string | null;
  latestLedger: number | null;
}

export interface SorobanNetwork {
  rpcUrl: string;
  networkPassphrase: string;
}

export interface SorobanErrorDetail {
  message: string;
  code?: string | number;
}

interface SorobanContextValue {
  contractId: string | undefined;
  setContractId: (id: string | undefined) => void;
  availableContracts: DeployedContract[];
  addContract: (contract: DeployedContract) => void;
  removeContract: (id: string) => void;
  events: NormalizedSorobanEvent[];
  health: RpcHealth;
  poller: SorobanEventPoller | null;
  rpcUrl: string | undefined;
  customRpcUrl: string | null;
  validateEndpoint: (url: string) => Promise<RpcValidationResult>;
  saveCustomEndpoint: (url: string) => Promise<RpcValidationResult>;
  clearCustomEndpoint: () => void;
  network: SorobanNetwork;
  setNetwork: (network: SorobanNetwork) => void;
  errorDetail?: SorobanErrorDetail;
}

const SorobanContext = createContext<SorobanContextValue>({
  contractId: undefined,
  setContractId: () => {},
  availableContracts: [],
  addContract: () => {},
  removeContract: () => {},
  events: [],
  health: { connected: false, lastCheck: 0, lastEventTimestamp: null, error: null },
  poller: null,
  rpcUrl: undefined,
  customRpcUrl: null,
  validateEndpoint: async () => ({
    ok: false,
    code: "unreachable",
    message: "Soroban provider is not available.",
    networkPassphrase: null,
    latestLedger: null,
  }),
  saveCustomEndpoint: async () => ({
    ok: false,
    code: "unreachable",
    message: "Soroban provider is not available.",
    networkPassphrase: null,
    latestLedger: null,
  }),
  clearCustomEndpoint: () => {},
  network: { rpcUrl: DEFAULT_RPC_URL, networkPassphrase: "" },
  setNetwork: () => {},
  errorDetail: undefined,
});

function extractErrorDetail(error: unknown): SorobanErrorDetail {
  if (error instanceof Error) {
    const code = (error as Error & { code?: string | number }).code;
    return { message: error.message || String(error), code };
  }
  if (typeof error === "string") {
    return { message: error };
  }
  if (error && typeof error === "object") {
    const record = error as { message?: unknown; code?: unknown };
    const message =
      typeof record.message === "string" && record.message
        ? record.message
        : JSON.stringify(error);
    const code =
      typeof record.code === "string" || typeof record.code === "number"
        ? record.code
        : undefined;
    return { message, code };
  }
  return { message: String(error) };
}

function logMockFallback(endpoint: string, error: unknown): void {
  const detail = extractErrorDetail(error);
  const log = (logger as { warn?: (msg: string, meta?: Record<string, unknown>) => void }).warn;
  const message = "Soroban provider fell back to mock data";
  const meta = { level: "warn", endpoint, reason: detail.message };
  if (typeof log === "function") {
    log.call(logger, message, meta);
  } else {
    logger.info(message, meta);
  }
}

export function useSoroban() {
  return useContext(SorobanContext);
}

export interface SorobanProviderProps {
  children: ReactNode;
  rpcUrl?: string;
  contractId?: string;
  defaultContractId?: string;
  expectedNetworkPassphrase?: string;
}

const CUSTOM_RPC_STORAGE_KEY = "soroban.customRpcUrl";

function readStoredCustomRpcUrl(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(CUSTOM_RPC_STORAGE_KEY);
  } catch {
    return null;
  }
}

function normalizeEndpoint(raw: string): { url: string | null; error: RpcValidationResult | null } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      url: null,
      error: {
        ok: false,
        code: "unreachable",
        message: "Enter an RPC endpoint URL before testing the connection.",
        networkPassphrase: null,
        latestLedger: null,
      },
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      url: null,
      error: {
        ok: false,
        code: "wrong-protocol",
        message:
          "That is not a valid URL. Use a full http(s) endpoint, e.g. https://rpc.example.org.",
        networkPassphrase: null,
        latestLedger: null,
      },
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      url: null,
      error: {
        ok: false,
        code: "wrong-protocol",
        message: `Unsupported protocol "${parsed.protocol}". Soroban RPC endpoints must use http or https.`,
        networkPassphrase: null,
        latestLedger: null,
      },
    };
  }

  return { url: parsed.toString(), error: null };
}

async function callGetHealth(url: string): Promise<RpcValidationResult> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getHealth", params: {} }),
    });
  } catch {
    return {
      ok: false,
      code: "unreachable",
      message:
        "Could not reach the endpoint. Check the URL, that the node is running, and CORS settings.",
      networkPassphrase: null,
      latestLedger: null,
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      code: "unreachable",
      message: `Endpoint responded with HTTP ${response.status}. It may not be a Soroban RPC server.`,
      networkPassphrase: null,
      latestLedger: null,
    };
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return {
      ok: false,
      code: "invalid-response",
      message: "Endpoint did not return valid JSON-RPC. Confirm it is a Soroban RPC server.",
      networkPassphrase: null,
      latestLedger: null,
    };
  }

  const result = (payload as { result?: Record<string, unknown> } | null)?.result;
  if (!result || typeof result !== "object") {
    const rpcError = (payload as { error?: { message?: string } } | null)?.error;
    return {
      ok: false,
      code: "invalid-response",
      message: rpcError?.message
        ? `RPC error: ${rpcError.message}`
        : "Endpoint did not return a getHealth result. It may not be a Soroban RPC server.",
      networkPassphrase: null,
      latestLedger: null,
    };
  }

  const status = typeof result.status === "string" ? result.status : null;
  if (status && status !== "healthy") {
    return {
      ok: false,
      code: "unreachable",
      message: `Endpoint reported status "${status}". The node is not healthy.`,
      networkPassphrase: null,
      latestLedger: null,
    };
  }

  const networkPassphrase =
    typeof result.networkPassphrase === "string" ? result.networkPassphrase : null;
  const latestLedger = typeof result.latestLedger === "number" ? result.latestLedger : null;

  return {
    ok: true,
    code: null,
    message: "Connection successful.",
    networkPassphrase,
    latestLedger,
  };
}

export function SorobanProvider({
  children,
  rpcUrl,
  contractId: propContractId,
  defaultContractId,
  expectedNetworkPassphrase,
}: SorobanProviderProps) {
  const [activeContractId, setActiveContractId] = useState<string | undefined>(() => {
    if (propContractId !== undefined) return propContractId;
    const stored = readSelectedContractFromStorage();
    if (stored !== undefined) return stored;
    return defaultContractId ?? getDefaultContractId();
  });

  const [availableContracts, setAvailableContracts] = useState<DeployedContract[]>(() =>
    readContractsFromStorage()
  );

  const [events, setEvents] = useState<NormalizedSorobanEvent[]>([]);
  const [health, setHealth] = useState<RpcHealth>({
    connected: false,
    lastCheck: 0,
    lastEventTimestamp: null,
    error: null,
  });
  const [customRpcUrl, setCustomRpcUrl] = useState<string | null>(() => readStoredCustomRpcUrl());
  const [network, setNetwork] = useState<SorobanNetwork>(() => ({
    rpcUrl: rpcUrl ?? readStoredCustomRpcUrl() ?? DEFAULT_RPC_URL,
    networkPassphrase: expectedNetworkPassphrase ?? "",
  }));
  const [errorDetail, setErrorDetail] = useState<SorobanErrorDetail | undefined>(undefined);
  const fallbackLoggedRef = useRef(false);

  const effectiveRpcUrl = rpcUrl ?? customRpcUrl ?? DEFAULT_RPC_URL;

  useEffect(() => {
    setNetwork((prev) => ({ ...prev, rpcUrl: effectiveRpcUrl }));
  }, [effectiveRpcUrl]);

  useEffect(() => {
    if (propContractId !== undefined) {
      setActiveContractId(propContractId);
    }
  }, [propContractId]);

  const setContractId = useCallback((id: string | undefined) => {
    setActiveContractId(id);
    if (id === undefined) {
      clearSelectedContractFromStorage();
    } else {
      writeSelectedContractToStorage(id);
    }
  }, []);

  const addContract = useCallback((contract: DeployedContract) => {
    setAvailableContracts((prev) => {
      const next = [...prev.filter((c) => c.id !== contract.id), contract];
      writeContractsToStorage(next);
      return next;
    });
  }, []);

  const removeContract = useCallback((id: string) => {
    setAvailableContracts((prev) => {
      const next = prev.filter((c) => c.id !== id);
      writeContractsToStorage(next);
      return next;
    });
    if (activeContractId === id) {
      setContractId(undefined);
    }
  }, [activeContractId, setContractId]);

  const validateEndpoint = useCallback(async (url: string): Promise<RpcValidationResult> => {
    const normalized = normalizeEndpoint(url);
    if (normalized.error || !normalized.url) {
      return normalized.error!;
    }
    return callGetHealth(normalized.url);
  }, []);

  const saveCustomEndpoint = useCallback(
    async (url: string): Promise<RpcValidationResult> => {
      const result = await validateEndpoint(url);
      if (result.ok) {
        const normalized = normalizeEndpoint(url);
        if (normalized.url) {
          setCustomRpcUrl(normalized.url);
          try {
            window.localStorage.setItem(CUSTOM_RPC_STORAGE_KEY, normalized.url);
          } catch {
            // ignore storage failures
          }
          setNetwork((prev) => ({
            ...prev,
            rpcUrl: normalized.url as string,
            networkPassphrase: result.networkPassphrase ?? prev.networkPassphrase,
          }));
        }
      }
      return result;
    },
    [validateEndpoint]
  );

  const clearCustomEndpoint = useCallback(() => {
    setCustomRpcUrl(null);
    try {
      window.localStorage.removeItem(CUSTOM_RPC_STORAGE_KEY);
    } catch {
      // ignore storage failures
    }
    setNetwork((prev) => ({ ...prev, rpcUrl: rpcUrl ?? DEFAULT_RPC_URL }));
  }, [rpcUrl]);

  const poller = useMemo<SorobanEventPoller | null>(() => {
    if (!network.rpcUrl) return null;
    return createSorobanEventPoller({
      rpcUrl: network.rpcUrl,
      contractId: activeContractId,
      onEvents: (incoming) => {
        setEvents((prev) => [...incoming, ...prev].slice(0, 200));
      },
      onHealth: (nextHealth) => {
        setHealth(nextHealth);
        if (nextHealth.error) {
          setErrorDetail(extractErrorDetail(nextHealth.error));
          if (!fallbackLoggedRef.current) {
            fallbackLoggedRef.current = true;
            logMockFallback(network.rpcUrl, nextHealth.error);
          }
        } else {
          setErrorDetail(undefined);
          fallbackLoggedRef.current = false;
        }
      },
    });
  }, [network.rpcUrl, activeContractId]);

  useEffect(() => {
    if (!poller) return;
    poller.start();
    return () => {
      poller.stop();
    };
  }, [poller]);

  const value = useMemo<SorobanContextValue>(
    () => ({
      contractId: activeContractId,
      setContractId,
      availableContracts,
      addContract,
      removeContract,
      events,
      health,
      poller,
      rpcUrl: network.rpcUrl,
      customRpcUrl,
      validateEndpoint,
      saveCustomEndpoint,
      clearCustomEndpoint,
      network,
      setNetwork,
      errorDetail,
    }),
    [
      activeContractId,
      setContractId,
      availableContracts,
      addContract,
      removeContract,
      events,
      health,
      poller,
      network,
      customRpcUrl,
      validateEndpoint,
      saveCustomEndpoint,
      clearCustomEndpoint,
      errorDetail,
    ]
  );

  return <SorobanContext.Provider value={value}>{children}</SorobanContext.Provider>;
}

export function useSorobanEvents() {
  return useSoroban().events;
}

export function useSorobanHealth() {
  return useSoroban().health;
}

export function useSorobanErrorDetail() {
  return useSoroban().errorDetail;
}

export function useSorobanRpcConfig() {
  const { rpcUrl, customRpcUrl, validateEndpoint, saveCustomEndpoint, clearCustomEndpoint } =
    useSoroban();
  return { rpcUrl, customRpcUrl, validateEndpoint, saveCustomEndpoint, clearCustomEndpoint };
}

export function useContractSelection() {
  const { contractId, setContractId, availableContracts, addContract, removeContract } =
    useSoroban();
  return { contractId, setContractId, availableContracts, addContract, removeContract };
}
