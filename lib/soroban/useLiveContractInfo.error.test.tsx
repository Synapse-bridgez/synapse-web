import React from "react";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ContractInfoPanel } from "@/components/dashboard/ContractInfoPanel";
import { useLiveContractInfo } from "./useLiveContractInfo";

const mocks = vi.hoisted(() => ({ contractId: "", simulate: vi.fn() }));

vi.mock("./SorobanProvider", () => ({ useSoroban: () => ({ contractId: mocks.contractId }) }));
vi.mock("@/lib/wallet/WalletProvider", () => ({
  useWallet: () => ({ address: "GWALLET", network: "testnet", lastSubmittedAt: 0 }),
}));
vi.mock("./contract", () => ({
  getCachedContractAbi: (_key: string, resolve: () => Promise<unknown>) => resolve(),
  simulateContractCall: mocks.simulate,
}));
vi.mock("@stellar/stellar-sdk", () => ({ scValToNative: (value: unknown) => value }));

type Method = "health" | "version";
const succeed = async (_rpc: string, _id: string, _addr: string, method: Method) => ({
  result: { retval: `live-${method}` },
});

let nextId = 0;

describe("useLiveContractInfo lookup failures", () => {
  beforeEach(() => {
    // The hook caches per contract id at module level, so use a fresh id each time.
    mocks.contractId = `CONTRACT_${nextId++}`;
    mocks.simulate.mockReset();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ status: 404, ok: false }))
    );
  });

  it("reports no error when the lookup succeeds", async () => {
    mocks.simulate.mockImplementation(succeed);
    const { result } = renderHook(() => useLiveContractInfo());
    await waitFor(() => expect(result.current.version).toBe("live-version"));
    expect(result.current.health).toBe("live-health");
    expect(result.current.error).toBeNull();
  });

  it("reports no error when the lookup succeeds with no data", async () => {
    mocks.simulate.mockResolvedValue({ result: undefined });
    const { result } = renderHook(() => useLiveContractInfo());
    await act(async () => {});
    expect(mocks.simulate).toHaveBeenCalledTimes(2);
    expect(result.current.error).toBeNull();
  });

  it("does not cache a partial result, so a remount still reports the failure", async () => {
    mocks.simulate.mockImplementation(async (...args: Parameters<typeof succeed>) => {
      if (args[3] === "version") throw new Error("version failed");
      return succeed(...args);
    });
    const first = renderHook(() => useLiveContractInfo());
    await waitFor(() => expect(first.result.current.error?.message).toBe("version failed"));
    first.unmount();

    const second = renderHook(() => useLiveContractInfo());
    await waitFor(() => expect(second.result.current.error?.message).toBe("version failed"));
  });

  it("renders the panel's error state on rejection and recovers on retry", async () => {
    function Harness() {
      const info = useLiveContractInfo();
      return <ContractInfoPanel info={info} error={info.error} onRetry={info.refresh} />;
    }
    mocks.simulate.mockRejectedValue(new Error("rpc down"));
    render(<Harness />);
    expect(await screen.findByRole("alert")).toHaveTextContent("rpc down");
    expect(screen.queryByText("relay signer")).not.toBeInTheDocument();

    mocks.simulate.mockImplementation(succeed);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("live-version")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
