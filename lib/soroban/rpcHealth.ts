import { logEvent, logger } from '@/lib/telemetry';

export interface RpcHealthResult {
  ok: boolean;
  latencyMs?: number;
  error?: string;
}

/**
 * Checks the health of a Soroban RPC endpoint and logs the outcome with timing.
 * Success is logged at debug level, failure at warn level, so healthy probes
 * do not spam info logs while failures leave a trace.
 */
export async function checkRpcHealth(
  rpcUrl: string,
  dependency = 'soroban_rpc',
): Promise<RpcHealthResult> {
  const start = Date.now();
  try {
    const response = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getHealth',
      }),
    });

    const durationMs = Date.now() - start;

    if (!response.ok) {
      const error = `RPC responded with status ${response.status}`;
      logger.warn('health dependency check failed', {
        dependency,
        durationMs,
        ok: false,
        error,
      });
      return { ok: false, latencyMs: durationMs, error };
    }

    const body = (await response.json()) as { result?: { status?: string } };
    const healthy = body?.result?.status === 'healthy';

    if (!healthy) {
      const error = `RPC reported unhealthy status: ${body?.result?.status ?? 'unknown'}`;
      logger.warn('health dependency check failed', {
        dependency,
        durationMs,
        ok: false,
        error,
      });
      return { ok: false, latencyMs: durationMs, error };
    }

    logger.debug('health dependency check succeeded', {
      dependency,
      durationMs,
      ok: true,
    });
    return { ok: true, latencyMs: durationMs };
  } catch (err) {
    const durationMs = Date.now() - start;
    const error = err instanceof Error ? err.message : String(err);
    logger.warn('health dependency check failed', {
      dependency,
      durationMs,
      ok: false,
      error,
    });
    return { ok: false, latencyMs: durationMs, error };
  }
}

/** Default deadline for a {@link getHealth} probe, in ms. */
export const DEFAULT_TIMEOUT_MS = 5_000;

/** Maximum length of an error string stored in a probe result. */
const MAX_ERROR_LENGTH = 200;

const DEFAULT_RPC_URL =
  process.env.NEXT_PUBLIC_SOROBAN_RPC_URL ?? 'https://soroban-testnet.stellar.org';

export interface HealthProbeResult {
  /** Whether the endpoint answered without error. */
  reachable: boolean;
  /** The probed URL, echoed back so a misconfigured endpoint is visible. */
  endpoint: string;
  latencyMs: number;
  /** Latest ledger number, if the endpoint returned one. */
  latestLedger?: number;
  /** Present only when `reachable` is false. */
  error?: string;
}

export interface GetHealthOptions {
  rpcUrl?: string;
  timeoutMs?: number;
  /** Injectable clock, for deterministic tests. */
  now?: () => number;
  /** Injectable probe, for deterministic tests. */
  fetchStatus?: (url: string) => Promise<{ latestLedger?: number }>;
}

/** Thrown by {@link withTimeout} when the deadline expires first. */
export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`RPC did not respond within ${ms}ms`);
    this.name = 'TimeoutError';
  }
}

/** Settles with `promise`, or rejects with {@link TimeoutError} after `ms`. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function defaultFetchStatus(url: string): Promise<{ latestLedger?: number }> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getHealth', params: {} }),
  });
  if (!response.ok) {
    throw new Error(`RPC responded with HTTP ${response.status}`);
  }
  const json = (await response.json()) as { result?: { latestLedger?: number } };
  return { latestLedger: json.result?.latestLedger };
}

/** Last known reachability per endpoint, so a recovery is logged only once. */
const lastReachable = new Map<string, boolean>();

/**
 * Probes the Soroban RPC endpoint and returns a structured result; it does not
 * throw when the endpoint is down. Failures and recoveries are logged, while
 * ordinary successful probes stay silent.
 */
export async function getHealth(options: GetHealthOptions = {}): Promise<HealthProbeResult> {
  const {
    rpcUrl = DEFAULT_RPC_URL,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    now = Date.now,
    fetchStatus = defaultFetchStatus,
  } = options;
  const startedAt = now();

  try {
    const { latestLedger } = await withTimeout(fetchStatus(rpcUrl), timeoutMs);
    const latencyMs = now() - startedAt;
    if (lastReachable.get(rpcUrl) === false) {
      logEvent('rpc_probe_recovered', { endpoint: rpcUrl, latencyMs });
    }
    lastReachable.set(rpcUrl, true);
    return {
      reachable: true,
      endpoint: rpcUrl,
      latencyMs,
      ...(latestLedger !== undefined ? { latestLedger } : {}),
    };
  } catch (err) {
    const latencyMs = now() - startedAt;
    const error = (err instanceof Error ? err.message : String(err)).slice(0, MAX_ERROR_LENGTH);
    logEvent('rpc_probe_failed', {
      endpoint: rpcUrl,
      latencyMs,
      error,
      isTimeout: err instanceof TimeoutError,
    });
    lastReachable.set(rpcUrl, false);
    return { reachable: false, endpoint: rpcUrl, latencyMs, error };
  }
}
