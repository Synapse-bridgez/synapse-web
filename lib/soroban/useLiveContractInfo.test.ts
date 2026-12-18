import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { useLiveContractInfo } from './useLiveContractInfo';
import * as contractModule from './contract';

// Mock the underlying contract fetch so we can count calls and control results.
vi.mock('./contract', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./contract')>();
  return {
    ...actual,
    getContractInfo: vi.fn(),
  };
});

const mockedGetContractInfo = vi.mocked(contractModule.getContractInfo);

const CONTRACT_A = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4';
const CONTRACT_B = 'CBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBSC4';

const makeInfo = (id: string) => ({
  id,
  name: `Contract ${id}`,
  symbol: 'TEST',
  decimals: 7,
  totalSupply: '1000000',
});

describe('useLiveContractInfo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetContractInfo.mockImplementation(async (id: string) => makeInfo(id));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches once when rendered twice with the same contract id', async () => {
    const first = renderHook(() => useLiveContractInfo(CONTRACT_A));

    await waitFor(() => {
      expect(first.result.current.loading).toBe(false);
    });

    expect(mockedGetContractInfo).toHaveBeenCalledTimes(1);
    expect(mockedGetContractInfo).toHaveBeenCalledWith(CONTRACT_A);

    // Re-render the same hook instance with the same id: should not refetch.
    first.rerender();

    await waitFor(() => {
      expect(first.result.current.loading).toBe(false);
    });

    expect(mockedGetContractInfo).toHaveBeenCalledTimes(1);

    // Render a second, independent hook instance with the same id: should reuse cache.
    const second = renderHook(() => useLiveContractInfo(CONTRACT_A));

    await waitFor(() => {
      expect(second.result.current.loading).toBe(false);
    });

    expect(mockedGetContractInfo).toHaveBeenCalledTimes(1);
    expect(second.result.current.info).toEqual(makeInfo(CONTRACT_A));

    first.unmount();
    second.unmount();
  });

  it('triggers a new fetch when the contract id changes', async () => {
    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useLiveContractInfo(id),
      { initialProps: { id: CONTRACT_A } },
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(mockedGetContractInfo).toHaveBeenCalledTimes(1);
    expect(mockedGetContractInfo).toHaveBeenCalledWith(CONTRACT_A);

    rerender({ id: CONTRACT_B });

    await waitFor(() => {
      expect(mockedGetContractInfo).toHaveBeenCalledTimes(2);
    });

    expect(mockedGetContractInfo).toHaveBeenCalledWith(CONTRACT_B);

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.info).toEqual(makeInfo(CONTRACT_B));
  });

  it('refetches on explicit refresh even when the id is unchanged', async () => {
    const { result } = renderHook(() => useLiveContractInfo(CONTRACT_A));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(mockedGetContractInfo).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.refresh?.();
    });

    await waitFor(() => {
      expect(mockedGetContractInfo).toHaveBeenCalledTimes(2);
    });
  });

  it('exposes error state when the fetch fails', async () => {
    mockedGetContractInfo.mockRejectedValueOnce(new Error('rpc failure'));

    const { result } = renderHook(() => useLiveContractInfo(CONTRACT_A));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.error).toBeTruthy();
    expect(result.current.info).toBeNull();
  });
});