import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ server: vi.fn(), signTransaction: vi.fn() }));

vi.mock("@/lib/wallet/kit", () => ({
  StellarWalletsKit: { signTransaction: mocks.signTransaction },
  ensureWalletKitInitialized: vi.fn(),
}));
vi.mock("@/lib/config", () => ({ appConfig: { rpcUrl: "", contractId: "" } }));
vi.mock("@stellar/stellar-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@stellar/stellar-sdk")>();
  return { ...actual, rpc: { ...actual.rpc, Server: mocks.server } };
});

import {
  estimateContractCallFee,
  getCachedContractAbi,
  invalidateContractAbiCache,
  invokeContract,
  simulateContractCall,
} from "./contract";

const RPC_URL = "https://rpc.example.com";
const INVALID_IDS: Array<[string, unknown]> = [
  ["an empty string", ""],
  ["whitespace", " \t\n"],
  ["undefined", undefined],
  ["null", null],
  ["a number", 42],
];

describe("contract id validation (#666)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invalidateContractAbiCache();
  });

  describe.each(INVALID_IDS)("given %s", (_name, value) => {
    const id = value as string;

    it.each([
      ["invokeContract", invokeContract],
      ["simulateContractCall", simulateContractCall],
      ["estimateContractCallFee", estimateContractCallFee],
    ])("%s rejects before touching the network or wallet", async (_fn, call) => {
      await expect(call(RPC_URL, id, "GSOURCE", "health")).rejects.toThrow(/^Invalid contract id/);
      expect(mocks.server).not.toHaveBeenCalled();
      expect(mocks.signTransaction).not.toHaveBeenCalled();
    });

    it("getCachedContractAbi rejects without running the resolver", async () => {
      const resolver = vi.fn(async () => "abi");
      await expect(getCachedContractAbi(id, resolver)).rejects.toThrow(/^Invalid contract id/);
      expect(resolver).not.toHaveBeenCalled();
    });
  });

  it("still resolves and caches a valid id", async () => {
    const resolver = vi.fn(async () => "abi");
    await expect(getCachedContractAbi("CVALID", resolver)).resolves.toBe("abi");
    await expect(getCachedContractAbi("CVALID", resolver)).resolves.toBe("abi");
    expect(resolver).toHaveBeenCalledTimes(1);
  });
});
