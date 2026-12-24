import { logger } from '@/lib/telemetry';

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
