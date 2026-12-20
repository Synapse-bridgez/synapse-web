/**
 * Tests for the structured failure/recovery logging added to getHealth.
 *
 * The existing rpcHealth.test.ts covers the core health-check contract
 * (reachability, latency, timeout, error truncation). These tests focus
 * exclusively on the logging behaviour required by the issue:
 *
 *   - logEvent("rpc_probe_failed") is called on a failed probe, and receives
 *     the endpoint URL, elapsed time and error message.
 *   - logEvent is NOT called on a successful probe.
 *   - logEvent("rpc_probe_recovered") is called exactly once when a previously
 *     failing endpoint comes back up.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import * as telemetry from "@/lib/telemetry";
import { getHealth } from "./rpcHealth";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function failingFetch(message: string) {
  return vi.fn(async () => { throw new Error(message); }) as never;
}

function successfulFetch(latestLedger = 42) {
  return vi.fn(async () => ({ latestLedger })) as never;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("getHealth — structured probe logging", () => {
  let logSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    logSpy = vi.spyOn(telemetry, "logEvent").mockImplementation(() => {});
    vi.restoreAllMocks();
    // Re-spy after restoreAllMocks so each test starts clean.
    logSpy = vi.spyOn(telemetry, "logEvent").mockImplementation(() => {});
  });

  it("calls logEvent('rpc_probe_failed') when the fetch throws", async () => {
    await getHealth({
      rpcUrl: "https://rpc.example.com",
      fetchStatus: failingFetch("connection refused"),
    });

    expect(logSpy).toHaveBeenCalledWith(
      "rpc_probe_failed",
      expect.objectContaining({
        endpoint: "https://rpc.example.com",
        error: "connection refused",
      }),
    );
  });

  it("includes latencyMs in the failure log", async () => {
    let t = 1000;
    const clock = { now: () => t };

    await getHealth({
      rpcUrl: "https://rpc.example.com",
      now: clock.now,
      fetchStatus: vi.fn(async () => { t += 123; throw new Error("boom"); }) as never,
    });

    expect(logSpy).toHaveBeenCalledWith(
      "rpc_probe_failed",
      expect.objectContaining({ latencyMs: 123 }),
    );
  });

  it("sets isTimeout=true in the failure log for a timed-out probe", async () => {
    await getHealth({
      rpcUrl: "https://rpc.example.com",
      timeoutMs: 10,
      fetchStatus: vi.fn(() => new Promise<never>(() => {})) as never,
    });

    expect(logSpy).toHaveBeenCalledWith(
      "rpc_probe_failed",
      expect.objectContaining({ isTimeout: true }),
    );
  });

  it("does NOT call logEvent on a successful probe", async () => {
    await getHealth({
      rpcUrl: "https://rpc.example.com",
      fetchStatus: successfulFetch(),
    });

    expect(logSpy).not.toHaveBeenCalled();
  });

  it("calls logEvent('rpc_probe_recovered') when a previously failing endpoint succeeds", async () => {
    const url = `https://recovery-test-${Date.now()}.example.com`;

    // First probe — fails, sets lastReachable to false.
    await getHealth({ rpcUrl: url, fetchStatus: failingFetch("down") });
    logSpy.mockClear();

    // Second probe — succeeds, should emit recovery.
    await getHealth({ rpcUrl: url, fetchStatus: successfulFetch() });

    expect(logSpy).toHaveBeenCalledWith(
      "rpc_probe_recovered",
      expect.objectContaining({ endpoint: url }),
    );
  });

  it("does NOT emit a recovery log on a first-ever successful probe", async () => {
    const url = `https://first-ever-${Date.now()}.example.com`;

    await getHealth({ rpcUrl: url, fetchStatus: successfulFetch() });

    expect(logSpy).not.toHaveBeenCalled();
  });

  it("logs the error message, not just a boolean, so operators can distinguish timeout vs bad URL", async () => {
    await getHealth({
      rpcUrl: "https://rpc.example.com",
      fetchStatus: failingFetch("ENOTFOUND rpc.example.com"),
    });

    const [, context] = logSpy.mock.calls[0]!;
    expect((context as Record<string, unknown>).error).toContain("ENOTFOUND");
  });

  it("truncates very long error messages in the log", async () => {
    await getHealth({
      rpcUrl: "https://rpc.example.com",
      fetchStatus: failingFetch("x".repeat(5_000)),
    });

    const [, context] = logSpy.mock.calls[0]!;
    expect(((context as Record<string, unknown>).error as string).length).toBeLessThanOrEqual(200);
  });
});
