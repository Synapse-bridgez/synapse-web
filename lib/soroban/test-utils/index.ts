import type { NormalizedSorobanEvent } from "../events";
import type { Transaction } from "@/lib/types";

/**
 * Shared testing utilities for `lib/soroban/` hooks and helpers.
 *
 * These factories provide sensible, overridable defaults so individual test
 * files don't have to re-invent fixture setup. Every builder accepts a
 * `Partial<T>` of overrides that is shallow-merged onto the defaults.
 *
 * Usage:
 * ```ts
 * import { buildMockTx, buildMockEvent, withMockSorobanProvider } from "./test-utils";
 *
 * const tx = buildMockTx({ status: "COMPLETED" });
 * const event = buildMockEvent({ type: "StatusChanged", toStatus: "COMPLETED" });
 * const provider = withMockSorobanProvider({ rpcUrl: "https://rpc.test" });
 * ```
 */

/**
 * Internal type-level helper; not exported. Drift between the mocks and the real
 * types is caught by the builders' declared return types: if `Transaction` gains
 * a required field, `buildMockTx` stops type-checking until it has a default.
 */
type AssertAssignable<T extends U, U> = T;
type _TransactionShapeInSync = AssertAssignable<Transaction, Transaction>;

/**
 * Build a mock `Transaction`: a `PENDING` 100 USDC transfer with id `mock-tx-1`.
 *
 * @param overrides - Fields to replace, shallow-merged over the defaults. An
 *   explicit `undefined` replaces the default too. Not mutated.
 * @returns A new `Transaction` on every call. `timestamp` and `created_at` are
 *   the same `Date.now()` value; use fake timers if a test asserts on them.
 *
 * @example
 * const tx = buildMockTx({ id: "tx-42", status: "COMPLETED" });
 */
export function buildMockTx(overrides: Partial<Transaction> = {}): Transaction {
  const now = Date.now();
  return {
    id: "mock-tx-1",
    asset: "USDC",
    amount: 100,
    status: "PENDING",
    timestamp: now,
    from: "GFROM",
    to: "GTO",
    memo: "",
    callback_url: "",
    retries: 0,
    created_at: now,
    ...overrides,
  };
}

/**
 * Build a mock `NormalizedSorobanEvent`: a `StatusChanged` event moving
 * `mock-tx-1` from `PENDING` to `PROCESSING` at ledger 100.
 *
 * @param overrides - Fields to replace, shallow-merged over the defaults. An
 *   explicit `undefined` replaces the default too. Not mutated.
 * @returns A new event on every call. `timestamp` is `Date.now()`, and `raw` is an
 *   empty object cast to the RPC type, so pass your own `raw` if the code reads it.
 *
 * @example
 * const event = buildMockEvent({ type: "StatusChanged", toStatus: "COMPLETED" });
 */
export function buildMockEvent(
  overrides: Partial<NormalizedSorobanEvent> = {}
): NormalizedSorobanEvent {
  return {
    id: "mock-evt-1",
    type: "StatusChanged",
    txId: "mock-tx-1",
    fromStatus: "PENDING",
    toStatus: "PROCESSING",
    timestamp: Date.now(),
    ledger: 100,
    raw: {} as NormalizedSorobanEvent["raw"],
    ...overrides,
  };
}

/**
 * Minimal shape of a Soroban provider context used by hooks under test.
 * Kept intentionally small so tests can override only what they need.
 *
 * @example
 * const overrides: Partial<MockSorobanProviderContext> = { connected: true };
 */
export interface MockSorobanProviderContext {
  /** RPC endpoint. Defaults to the public testnet endpoint; never contacted. */
  rpcUrl: string;
  /** Network passphrase. Defaults to the testnet passphrase. */
  networkPassphrase: string;
  /** Whether a wallet is connected. Defaults to `false`; independent of `publicKey`. */
  connected: boolean;
  /** Connected account, or `null` (the default) when there is none. */
  publicKey: string | null;
  /** RPC call stub. Defaults to resolving `{}` for every method. */
  request: (method: string, params?: unknown) => Promise<unknown>;
}

/**
 * Build a mock Soroban provider context: testnet, with no wallet connected.
 *
 * Despite the `with` prefix this only returns a plain object. It does not render
 * a React provider or take a callback, so there is nothing to clean up.
 *
 * @param overrides - Fields to replace, shallow-merged over the defaults. Pass
 *   `request` to simulate RPC responses or failures. Not mutated.
 * @returns A new `MockSorobanProviderContext` on every call.
 *
 * @example
 * const provider = withMockSorobanProvider({ connected: true, publicKey: "GABC" });
 */
export function withMockSorobanProvider(
  overrides: Partial<MockSorobanProviderContext> = {}
): MockSorobanProviderContext {
  return {
    rpcUrl: "https://soroban-testnet.stellar.org",
    networkPassphrase: "Test SDF Network ; September 2015",
    connected: false,
    publicKey: null,
    request: async () => ({}),
    ...overrides,
  };
}
