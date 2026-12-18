import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLiveTransactions } from './useLiveTransactions';

vi.mock('./rateLimiter', () => ({
  rateLimitedFetch: vi.fn(),
}));

import { rateLimitedFetch } from './rateLimiter';

const mockedFetch = vi.mocked(rateLimitedFetch);

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  });
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    get: () => state === 'hidden',
  });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('useLiveTransactions', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockedFetch.mockReset();
    mockedFetch.mockResolvedValue({
      ok: true,
      json: async () => [],
    } as unknown as Response);
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => false,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.dispatchEvent(new Event('visibilitychange'));
  });

  it('does not poll while the tab is hidden', async () => {
    const { unmount } = renderHook(() => useLiveTransactions({ intervalMs: 1000 }));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mockedFetch).toHaveBeenCalledTimes(1);

    act(() => {
      setVisibility('hidden');
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(mockedFetch).toHaveBeenCalledTimes(1);

    act(() => {
      setVisibility('visible');
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(mockedFetch).toHaveBeenCalledTimes(2);

    unmount();
  });

  it('triggers exactly one immediate fetch when the tab becomes visible again', async () => {
    const { unmount } = renderHook(() => useLiveTransactions({ intervalMs: 1000 }));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mockedFetch).toHaveBeenCalledTimes(1);

    act(() => {
      setVisibility('hidden');
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(mockedFetch).toHaveBeenCalledTimes(1);

    act(() => {
      setVisibility('visible');
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(mockedFetch).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(999);
    });
    expect(mockedFetch).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(mockedFetch).toHaveBeenCalledTimes(3);

    unmount();
  });
});
