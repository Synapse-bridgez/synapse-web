import { NextResponse } from "next/server";

import { getHealth } from "@/lib/soroban/rpcHealth";
import { logger } from "@/lib/telemetry";

/**
 * Synthetic health endpoint for the deployed dashboard.
 *
 * The external monitor polls this on a schedule. Two things are checked
 * separately, because they need different responses:
 *
 * - **app** — this route and the deployment answering at all.
 * - **rpc** — a real `getHealth` call to the configured Soroban endpoint, so an
 *   RPC provider outage is detected here rather than being reported as the
 *   dashboard being down.
 *
 * The two are reported independently in the body (`app.reachable` vs
 * `rpc.reachable`), and a failed or timed-out RPC probe returns 503 with
 * `status: "degraded"` so status-code-based monitors alert on it.
 *
 * Never cached: a cached 200 would hide exactly the outage this exists to catch.
 */

export const dynamic = "force-dynamic";
export const revalidate = 0;

const MAX_LIMIT = 100;
const INTEGER = /^-?\d+$/;
const NO_STORE = { "cache-control": "no-store, no-cache, must-revalidate" };

/**
 * Non-integers are rejected; out-of-range integers are clamped to page >= 1 and
 * 1 <= limit <= MAX_LIMIT.
 */
function parsePagination(searchParams: URLSearchParams) {
  const rawPage = searchParams.get("page") ?? "1";
  const rawLimit = searchParams.get("limit") ?? String(MAX_LIMIT);
  if (!INTEGER.test(rawPage) || !INTEGER.test(rawLimit)) {
    return { error: "page and limit must be integers" } as const;
  }
  return {
    page: Math.max(1, Number(rawPage)),
    limit: Math.min(MAX_LIMIT, Math.max(1, Number(rawLimit))),
  };
}

/**
 * Writes the one `console.error` line that tells an operator which dependency
 * check caused a non-200. JSON keeps it on a single line for log aggregators.
 */
function logFailedCheck(check: string, error: string | undefined): void {
  console.error(
    JSON.stringify({
      event: "health_check_failed",
      check,
      error: error ?? "unknown error",
      timestamp: new Date().toISOString(),
    }),
  );
}

export async function GET(request?: Request) {
  const pagination = parsePagination(
    new URLSearchParams(request ? new URL(request.url).search : ""),
  );
  if ("error" in pagination) {
    return NextResponse.json(
      { error: pagination.error },
      { status: 400, headers: NO_STORE },
    );
  }
  // shortcut: page/limit are validated and clamped but not applied, because the body has no list to page; apply them when a list is added.

  // If this line runs at all, the deployment is serving.
  let rpcResult: Awaited<ReturnType<typeof getHealth>>;
  const rpcStartedAt = Date.now();
  try {
    rpcResult = await getHealth();
  } catch (probeError) {
    // getHealth is designed to catch internally, but guard against unexpected throws
    // so monitoring receives a machine-readable 503 body rather than an unstructured 500.
    const message = probeError instanceof Error ? probeError.message : String(probeError);
    logger.warn("health dependency check failed", {
      dependency: "rpc",
      durationMs: Date.now() - rpcStartedAt,
      ok: false,
      error: message,
    });
    logFailedCheck("rpc", message);
    return NextResponse.json(
      {
        status: "error",
        app: { reachable: true },
        rpc: { reachable: false, error: message },
        checkedAt: new Date().toISOString(),
      },
      {
        status: 503,
        headers: { "cache-control": "no-store, no-cache, must-revalidate" },
      }
    );
  }

  const rpcDurationMs = Date.now() - rpcStartedAt;
  if (rpcResult.reachable) {
    logger.debug("health dependency check", {
      dependency: "rpc",
      durationMs: rpcDurationMs,
      ok: true,
    });
  } else {
    logger.warn("health dependency check failed", {
      dependency: "rpc",
      durationMs: rpcDurationMs,
      ok: false,
      error: rpcResult.error,
    });
    logFailedCheck("rpc", rpcResult.error);
  }

  const body = {
    status: rpcResult.reachable ? "ok" : "degraded",
    app: { reachable: true },
    rpc: rpcResult,
    checkedAt: new Date().toISOString(),
  };

  return NextResponse.json(body, {
    // 503 when the RPC probe fails so status-code-based monitors alert on it.
    status: rpcResult.reachable ? 200 : 503,
    headers: NO_STORE,
  });
}
