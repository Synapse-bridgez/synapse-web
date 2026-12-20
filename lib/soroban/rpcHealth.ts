import { logEvent } from "@/lib/telemetry";

// ---------------------------------------------------------------------------
// Public constants
// ---------------------------------------------------------------------------

export const DEFAULT_TIMEOUT_MS = 5_000;

/** Maximum length of an error string stored in a health result. */
const MAX_ERROR_LENGTH = 200;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RpcHealthResult {
  /** Whether the endpoint answered without error. */
  reachable: boolean;
  /** The probed URL, echoed back so callers can surface a misconfigured endpoint. */
  endpoint: string;
  /** Round-trip time in ms, measured from just before the fetch to just after. */
  latencyMs: number;
  /** Latest ledger number if the endpoint returned one. */
  latestLedger?: number;
  /** Present only when `reachable` is false. */
  error?: string;
}

/** Injected by callers that need deterministic clock control in tests. */
export interface GetHealthOptions {
  rpcUrl?: string;
  timeoutMs?: number;
  now?: () => number;
  /** Injectable fetch-like helper (e.g. the Stellar SDK's `Server` wrapper). */
  fetchStatus?: (url: string) => Promise<{ latestLedger?: number }>;
}

// ---------------------------------------------------------------------------
// TimeoutError
// ---------------------------------------------------------------------------

/** Thrown by `withTimeout` when the deadline expires before the promise settles. */
export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`RPC did not respond within ${ms}ms`);
    this.name = "TimeoutError";
  }
}

// ---------------------------------------------------------------------------
// withTimeout
// ---------------------------------------------------------------------------

/**
 * Races `promise` against a deadline. Rejects with `TimeoutError` if the
 * deadline expires first; otherwise settles with the promise's own value or
 * rejection.
 */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err)   => { clearTimeout(timer); reject(err); },
    );
  });
}

// ---------------------------------------------------------------------------
// Recovery tracking
// ---------------------------------------------------------------------------

/**
 * Tracks the last known reachability state per endpoint so the logger can
 * emit a recovery event exactly once when a previously failing endpoint comes
 * back up, without logging on every successful probe.
 *
 * Keyed by endpoint URL. `undefined` means "never probed".
 */
const lastReachable = new Map<string, boolean>();

// ---------------------------------------------------------------------------
// getHealth
// ---------------------------------------------------------------------------

const DEFAULT_RPC_URL =
  process.env.NEXT_PUBLIC_SOROBAN_RPC_URL ?? "https://soroban-testnet.stellar.org";

/**
 * Probes the Soroban RPC endpoint and returns a structured health result.
 *
 * **Logging contract**
 * - Logs on failure (new failure or continuing failure) — operators see the
 *   endpoint, elapsed time and error message.
 * - Logs on recovery — operators see that a previously failing endpoint is
 *   healthy again.
 * - Does **not** log on every successful probe — the happy path is silent.
 *
 * The return shape is kept stable so `useSorobanStatus` and `HealthWidget`
 * continue to work without changes.
 */
export async function getHealth(options: GetHealthOptions = {}): Promise<RpcHealthResult> {
  const {
    rpcUrl = DEFAULT_RPC_URL,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    now = Date.now,
    fetchStatus = defaultFetchStatus,
  } = options;

  const startedAt = now();

  try {
    const data = await withTimeout(fetchStatus(rpcUrl), timeoutMs);
    const latencyMs = now() - startedAt;

    const result: RpcHealthResult = {
      reachable: true,
      endpoint: rpcUrl,
      latencyMs,
      ...(data.latestLedger !== undefined ? { latestLedger: data.latestLedger } : {}),
    };

    // Emit a recovery log if the endpoint was previously unreachable.
    if (lastReachable.get(rpcUrl) === false) {
      logEvent("rpc_probe_recovered", {
        endpoint: rpcUrl,
        latencyMs,
      });
    }
    lastReachable.set(rpcUrl, true);

    return result;
  } catch (err) {
    const latencyMs = now() - startedAt;
    const rawMessage = toErrorMessage(err);
    const errorMessage = rawMessage.slice(0, MAX_ERROR_LENGTH);

    // Always log on failure — timeout, bad URL, 5xx, network error, etc.
    logEvent("rpc_probe_failed", {
      endpoint: rpcUrl,
      latencyMs,
      error: errorMessage,
      isTimeout: err instanceof TimeoutError,
    });

    lastReachable.set(rpcUrl, false);

    return {
      reachable: false,
      endpoint: rpcUrl,
      latencyMs,
      error: errorMessage,
    };
  }
}

// ---------------------------------------------------------------------------
// Legacy export — keeps probeRpcHealth callers (useSorobanStatus) working
// ---------------------------------------------------------------------------

export type RpcHealthStatus = "ok" | "degraded" | "unhealthy";

export interface RpcHealthProbeResult {
  status: RpcHealthStatus;
  latencyMs: number | null;
  checkedAt: number;
  error?: string;
}

export interface RpcHealthProbeOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Minimum interval between probes for the same endpoint. Defaults to 1000ms. */
  minIntervalMs?: number;
}

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_MIN_INTERVAL_MS = 1000;

interface ProbeGuardState {
  lastProbeAt: number;
  lastResult: RpcHealthResult;
}

const probeGuard = new Map<string, ProbeGuardState>();

/**
 * Reset the debounce guard for a given endpoint (or all endpoints when omitted).
 */
export function resetRpcHealthGuard(rpcUrl?: string): void {
  if (rpcUrl === undefined) {
    probeGuard.clear();
  } else {
    probeGuard.delete(rpcUrl);
  }
}
/**
 * @deprecated Use `getHealth` directly. This shim translates the new result
 * shape back to the old one so existing consumers don't need changes.
 */
export async function probeRpcHealth(
  rpcUrl: string,
  options: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<RpcHealthProbeResult> {
  const result = await getHealth({
    rpcUrl,
    timeoutMs: options.timeoutMs,
    fetchStatus: options.fetchImpl
      ? (url) => defaultFetchStatus(url, options.fetchImpl)
      : undefined,
  });

  const status: RpcHealthStatus = result.reachable
    ? "ok"
    : result.error?.includes("did not respond within")
      ? "degraded"
      : "unhealthy";

  return {
    status,
    latencyMs: result.latencyMs,
    checkedAt: Date.now(),
    ...(result.error ? { error: result.error } : {}),
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function toErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err);
  } catch {
    return "Unknown RPC probe error";
  }
}

/**
 * Probe the Soroban RPC endpoint and report an explicit health status.
 *
 * A thrown error or timeout must never resolve to `ok`; it produces an
 * `unhealthy` (or `degraded` for timeouts) status carrying the error message.
 */
export async function probeRpcHealth(
  rpcUrl: string,
  options: RpcHealthProbeOptions = {},
): Promise<RpcHealthResult> {
  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    fetchImpl = fetch,
    minIntervalMs = DEFAULT_MIN_INTERVAL_MS,
  } = options;

  const now = Date.now();
  const guard = probeGuard.get(rpcUrl);
  if (guard && now - guard.lastProbeAt < minIntervalMs) {
    return guard.lastResult;
  }

  const checkedAt = now;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const response = await fetchImpl(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getHealth",
        params: {},
      }),
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;

    if (!response.ok) {
      const result: RpcHealthResult = {
        status: "unhealthy",
        latencyMs,
        checkedAt,
        error: `RPC responded with HTTP ${response.status}`,
      };
      probeGuard.set(rpcUrl, { lastProbeAt: checkedAt, lastResult: result });
      return result;
    }

    const result: RpcHealthResult = { status: "ok", latencyMs, checkedAt };
    probeGuard.set(rpcUrl, { lastProbeAt: checkedAt, lastResult: result });
    return result;
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const aborted = controller.signal.aborted;
    const result: RpcHealthResult = {
      status: aborted ? "degraded" : "unhealthy",
    return {
      status: "unhealthy",
      latencyMs,
      checkedAt,
      error: aborted
        ? `RPC probe timed out after ${timeoutMs}ms`
        : toErrorMessage(err),
    };
    probeGuard.set(rpcUrl, { lastProbeAt: checkedAt, lastResult: result });
    return result;
  } finally {
    clearTimeout(timer);
async function defaultFetchStatus(
  url: string,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<{ latestLedger?: number }> {
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getHealth", params: {} }),
  });

  if (!response.ok) {
    throw new Error(`RPC responded with HTTP ${response.status}`);
  }

  const json = (await response.json()) as { result?: { latestLedger?: number } };
  return { latestLedger: json.result?.latestLedger };
}
