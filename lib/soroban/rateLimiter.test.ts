import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RpcRateLimiter, computeBackoffDelay, rpcRateLimiter, withRateLimit } from "./rateLimiter";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Creates a limiter backed by fake timers so tests don't have to wait for
 * real wall-clock intervals.
 *
 * Call `destroy()` in afterEach to prevent timer leaks between tests.
 */
function makeLimiter(tokens = 3, intervalMs = 1_000): RpcRateLimiter {
  return new RpcRateLimiter(tokens, intervalMs);
}

function rateLimitError(): Error & { status: number } {
  const err = new Error("429 Too Many Requests") as Error & { status: number };
  err.status = 429;
  return err;
}

// ---------------------------------------------------------------------------
// Token consumption
// ---------------------------------------------------------------------------

describe("RpcRateLimiter — token consumption", () => {
  let limiter: RpcRateLimiter;

  beforeEach(() => {
    vi.useFakeTimers();
    limiter = makeLimiter(3, 1_000);
  });

const incrementCounter = vi.fn();

vi.mock('@/lib/telemetry', () => ({
  incrementCounter,
}));

import {
  RATE_LIMITER_REJECTION_COUNTER,
  RATE_LIMITER_REJECTION_REASONS,
  SorobanRateLimiter,
} from './rateLimiter';

describe('SorobanRateLimiter rejection metrics', () => {
  beforeEach(() => {
    incrementCounter.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('increments the rejection counter with the queue-full reason when the queue is full', async () => {
    const limiter = new SorobanRateLimiter({ maxConcurrent: 1, maxQueueSize: 1 });

    // Occupy the single concurrency slot with a call that never resolves.
    const inFlight = limiter.schedule(() => new Promise<void>(() => {}));
    // Fill the single queue slot.
    const queued = limiter.schedule(() => Promise.resolve());

    // This call should be rejected because the queue is full.
    await expect(limiter.schedule(() => Promise.resolve())).rejects.toThrow();

    expect(incrementCounter).toHaveBeenCalledWith(RATE_LIMITER_REJECTION_COUNTER, {
      reason: RATE_LIMITER_REJECTION_REASONS.QUEUE_FULL,
    });

    // Clean up pending promises so the test does not hang.
    void inFlight;
    void queued;
  });

  it('increments the rejection counter with the timeout reason when a queued call times out', async () => {
    vi.useFakeTimers();

    const limiter = new SorobanRateLimiter({
      maxConcurrent: 1,
      maxQueueSize: 1,
      queueTimeoutMs: 100,
    });

    // Occupy the single concurrency slot with a call that never resolves.
    const inFlight = limiter.schedule(() => new Promise<void>(() => {}));
    // Queue a call that will time out.
    const queued = limiter.schedule(() => Promise.resolve());

    const rejection = expect(queued).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(100);
    await rejection;

    expect(incrementCounter).toHaveBeenCalledWith(RATE_LIMITER_REJECTION_COUNTER, {
      reason: RATE_LIMITER_REJECTION_REASONS.TIMEOUT,
    });

    void inFlight;
  });
});

// ---------------------------------------------------------------------------
// Diagnostic logging when retries are exhausted
// ---------------------------------------------------------------------------

describe("withRateLimit — exhaustion logging", () => {
  const endpoint = "https://rpc.unreachable.example";

  it("logs exactly once with endpoint, method and attempt count after N failures", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const sleep = vi.fn(async () => {});
    const original = rateLimitError();
    const fn = vi.fn().mockRejectedValue(original);

    await expect(
      withRateLimit(fn, { maxAttempts: 3, sleep, endpoint, method: "simulateTransaction" })
    ).rejects.toBe(original);

    expect(fn).toHaveBeenCalledTimes(4);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith("[Soroban RPC] Call abandoned after retries", {
      endpoint,
      method: "simulateTransaction",
      attempts: 4,
    });
    errorSpy.mockRestore();
  });

  it("logs once with attempts=1 when a non-retryable error abandons the call", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const original = new Error("ECONNREFUSED");
    const fn = vi.fn().mockRejectedValue(original);

    await expect(
      withRateLimit(fn, { sleep: async () => {}, endpoint, method: "getAccount" })
    ).rejects.toBe(original);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0]![1]).toEqual({ endpoint, method: "getAccount", attempts: 1 });
    errorSpy.mockRestore();
  });

  it("does not log intermediate retries or successful calls", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fn = vi
      .fn()
      .mockRejectedValueOnce(rateLimitError())
      .mockRejectedValueOnce(rateLimitError())
      .mockResolvedValue("ok");

    await expect(
      withRateLimit(fn, { sleep: async () => {}, endpoint, method: "getAccount" })
    ).resolves.toBe("ok");

    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("never includes the error message (which may carry an account id) in the log", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const address = "GBZXN7PIRZGNMHGA728RGRYA72R6UGRM6X8J73V2S8L7D2Z5V5P8K3M4";
    const fn = vi.fn().mockRejectedValue(new Error(`Account not found: ${address}`));

    await expect(
      withRateLimit(fn, { sleep: async () => {}, endpoint, method: "getAccount" })
    ).rejects.toThrow(address);

    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain(address);
    errorSpy.mockRestore();
  });
});
