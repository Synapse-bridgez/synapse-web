import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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
