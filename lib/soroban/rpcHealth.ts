export type RpcHealthStatus = "ok" | "degraded" | "unhealthy";

export interface RpcHealthResult {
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
  }
}
