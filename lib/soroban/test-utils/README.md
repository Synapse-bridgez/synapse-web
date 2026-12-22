# `lib/soroban/test-utils`

Shared testing helpers for hooks and utilities under `lib/soroban/`. The goal is
to avoid re-inventing fixture setup in every test file.

## Usage

```ts
import { buildMockTx, buildMockEvent, withMockSorobanProvider } from "@/lib/soroban/test-utils";

// Transactions
const tx = buildMockTx({ id: "tx-42", status: "COMPLETED" });

// Events
const event = buildMockEvent({ toStatus: "COMPLETED", ledger: 250 });

// Provider context: returns a plain object, not a React provider
const ctx = withMockSorobanProvider({ connected: true, publicKey: "G..." });
expect(ctx.publicKey).toBe("G...");
```

## Exports

`index.ts` defines the following exports. Each has JSDoc covering its defaults,
parameters and return value.

- `buildMockTx`: a `Transaction` from `lib/types.ts`
- `buildMockEvent`: a `NormalizedSorobanEvent` from `lib/soroban/events.ts`
- `withMockSorobanProvider`: a `MockSorobanProviderContext`
- `MockSorobanProviderContext`: the type returned by `withMockSorobanProvider`

Every builder takes an optional object of overrides, shallow-merged over the
defaults, and returns a new object on each call.

## Keeping mocks in sync with the real types

`buildMockTx` and `buildMockEvent` declare the canonical types as their return
types. If one of those types gains a required field, `npm run typecheck` fails
until the builder supplies a default for it.

## Scope

Unit/component-test helpers only. End-to-end/Playwright helpers are intentionally
out of scope.
