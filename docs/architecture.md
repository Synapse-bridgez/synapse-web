---
title: Architecture
description: How the app is put together — data flow, the mock fallback, and where the ABI reference lives.
order: 3
---

Next.js 16 App Router, no backend. Everything interesting happens in the
browser, against Stellar Testnet.

Each tab is its own route. `lib/tabs.ts` is the source of truth for the tab
list: `TABS` holds `dashboard`, `transactions`, `admin` and `docs`,
`DEFAULT_TAB` is `dashboard`, `tabPath()` returns `/<tab>`, and
`tabFromPathname()` maps a pathname back to a tab, falling back to
`DEFAULT_TAB` for `/`, unknown names and paths deeper than one segment.

`app/[tab]/page.tsx` is the dynamic segment. `generateStaticParams()` returns
one `{ tab }` per entry in `TABS`, so each tab is prerendered, and
`dynamicParams = false` makes any other segment a 404. `app/page.tsx` also
renders `<Shell />` for `/`, which shows the default tab.

`components/Shell.tsx` builds its tab bar from `TABS`, passed through
`visibleTabs()` and `resolveActiveTab()` in `lib/flags/definitions.ts`. A tab
whose flag is off is removed from the bar, and an open tab that gets switched
off falls back to the first visible tab. Selecting a tab calls
`window.history.pushState()` with `tabPath()` instead of navigating, and a
`popstate` listener follows back and forward. Only the active tab's panel is
rendered in the body.

## Directory map

```text
app/
  layout.tsx        Root layout: metadata, self-hosted font, provider stack
  page.tsx          Renders <Shell /> at `/` (default tab)
  [tab]/page.tsx    One static page per tab; unknown segments 404
  globals.css       Design tokens and layout classes
components/
  Shell.tsx         Header, tab bar, body, footer
  dashboard/        StatCards, Pipeline, ContractInfoPanel, RecentTxTable
  transactions/     TransactionsTab, TxTable, TxDetailModal
  admin/            AdminTab (AdminCard + ConfirmDialog)
  docs/             DocsTab — in-app ABI reference
  ui/               ActionButton, Badge, ConfirmDialog, CopyButton, Field,
                    Panel, SorobanTip, TabErrorBoundary, Toast
lib/
  constants.ts      STATUS_META, colour tokens, ABI_ENDPOINTS
  tabs.ts           TABS, DEFAULT_TAB, tabPath, tabFromPathname
  types.ts          Transaction, ContractInfo, TxStatus, CallbackPayload
  mock-data.ts      MOCK_TXS, MOCK_CONTRACT_INFO
  utils.ts          shortId, elapsed, formatAmount
  config/           index.ts (public surface), env.ts (env parsing)
  wallet/           kit.ts, storage.ts, WalletProvider.tsx
  soroban/          args.ts, contract.ts, contractSelection.ts, events.ts,
                    SorobanProvider.tsx, transactionMerge.ts,
                    useLiveTransactions.ts, useLiveContractInfo.ts,
                    useSorobanStatus.ts
docs/               Documentation-site source (Markdown)
scripts/docs/       Documentation-site build (no framework, no new deps)
e2e/                Playwright specs
```

## The config layer

`lib/config/index.ts` is the single entry point for configuration. It draws a
line between the **public surface** and **internal helpers**:

- **Public** — `config` (the validated, frozen config object) and
  `environment` (the resolved environment name). These are the only exports
  other modules should import, and they are the ones covered by the stability
  contract: their shape will not change without a documented migration.
- **Internal** — everything else re-exported from `lib/config/env.ts`
  (raw env parsing helpers, defaults, and types). They stay available for
  in-repo use but are marked `@internal` in the source and may change at any
  time. Do not import them from outside `lib/config/`.

`lib/config/env.ts` owns the actual parsing and validation; `index.ts` only
re-exports and documents the contract. When adding a new export, decide
explicitly whether it belongs to the public surface or is internal, and label
it accordingly.

## The provider stack

`app/layout.tsx` nests three client providers, outermost first:

```text
ToastProvider
└── SorobanProvider      one RPC event poller, shared by every tab
    └── WalletProvider   address, connect, disconnect
```

`SorobanProvider` is mounted once, above the tab switcher, so switching tabs
does not restart the event poller or re-open an RPC connection. It holds both
the merged event list and the health record that the footer renders.

`WalletProvider` owns `ensureWalletKitInitialized()` and the selected-wallet
id in `localStorage`. Nothing else talks to `StellarWalletsKit` directly except
`lib/soroban/contract.ts`, which needs the sign call.

Contract selection lives in `lib/soroban/contractSelection.ts`. Its exports name
the source they read or write: `readSelectedContractFromStorage()` and
`writeSelectedContractToStorage()` for the persisted `localStorage` value,
`readSelectedContractFromUrl()` and `writeSelectedContractToUrl()` for the
`?contract=` query parameter, and `useSelectedContractState()` for the React
state shared by `SorobanProvider`, `ContractSwitcher` and `ContractOption`.
=======

## Feature flags

`lib/flags/` lets a tab or component be switched off, or rolled out to a
percentage of visitors, without removing its code.

- **Definition.** Every flag is an entry in `FLAGS` in
  `lib/flags/definitions.ts`, with a `defaultValue` that is safe to ship on its
  own. Only keys in this registry are evaluated.
- **Evaluation.** `resolveFlag()` in `lib/flags/evaluate.ts` is a pure function.
  It takes the first value it finds, in this order: remote override, then the
  `NEXT_PUBLIC_FEATURE_FLAG_<KEY>` build-time variable, then `defaultValue`. If
  that value is on, a rollout percentage can narrow it to a stable subset of
  visitors. A percentage never turns a flag on.
- **Consumption.** `FlagProvider` (`lib/flags/FlagProvider.tsx`) is mounted in
  `app/layout.tsx`, inside `WalletProvider`. The first render has no remote
  overrides. An effect then calls `loadFlags()` from `lib/flags/remoteConfig.ts`
  once, and again whenever `refresh()` is called. Components read the result
  with `useFlag(key)` or `useFlags()`.

> **Remote overrides do not currently take effect.** `resolveFlag()` supports
> them, but `remoteConfig.ts` imports `FLAG_DEFINITIONS`, which `definitions.ts`
> does not export, so a payload naming a declared flag is handled as a failed
> fetch. A payload wrapped in `{ "flags": … }` is read as having no overrides.
> Until that is fixed, a flag resolves to its environment variable or its
> default.

### Example: the admin tab

`TAB_FLAGS` in `definitions.ts` maps the `admin` tab to the `tab.admin` flag.
`components/Shell.tsx` reads the flag with `useFlag("tab.admin")` and passes it,
through a predicate, to two helpers from `definitions.ts`:

- `visibleTabs()` removes the tab from the tab bar when the flag is off.
- `resolveActiveTab()` moves the user to the first visible tab if the one they
  have open is switched off.

`tab.admin` defaults to `true`, so the tab shows unless something turns it off.
Building with `NEXT_PUBLIC_FEATURE_FLAG_TAB_ADMIN=false` hides it. A tab with no
entry in `TAB_FLAGS` is always visible.

To add a flag, see the [feature flags README](https://github.com/Synapse-bridgez/synapse-web/blob/main/lib/flags/README.md).

## Data flow

All RPC traffic goes through `SorobanProvider`, which owns the single event
poller and publishes its state on a React context. Components never talk to
`rpc.Server` directly; they read the context through the hooks in
`lib/soroban/`.

```text
SorobanProvider (lib/soroban/SorobanProvider.tsx)
  │  polls rpc.Server.getEvents(), tracks health + failover
  │  exposes context: events, health, contractId, network
  │
  ├── useSorobanEvents() ──> useLiveTransactions()
  │                             │  merges live events over MOCK_TXS
  │                             │  (transactionMerge.ts)
  │                             │  enriches placeholders via
  │                             │  simulateContractCall()
  │                             ▼
  │                           tables, stat cards
  │
  ├── useSoroban() ──> useLiveContractInfo()
  │                      │  health() / version() through
  │                      │  getCachedContractAbi() + simulateContractCall()
  │                      ▼
  │                    ContractInfoPanel
  │
  └── useSorobanHealth() ──> useSorobanStatus()
                               │  derives connection status + failover state
                               ▼
                             footer status indicator

WalletProvider.address ──> invokeContract() ──> TransactionBuilder
                                               -> signTransaction (extension)
                                               -> sendTransaction
                                               -> pollTransaction
```

Read-only paths (`simulateContractCall`) build the same transaction and call
`simulateTransaction()` instead, so a `get_transaction` lookup needs an address
but never a signature. `useLiveContractInfo` uses that same read-only path to
read `health()` and `version()` from the contract, with the ABI served from
`getCachedContractAbi()`.
=======

## Mock data and the live path

`useLiveTransactions` and `useLiveContractInfo` both start from a mock baseline
and overlay live data when a wallet and a contract are available.
`transactionMerge.ts` owns that rule: the mock rows are the floor, live events
are merged on top, and a live row always wins over a mock row with the same id.
That is what keeps the UI explorable with zero configuration while still showing
real data the moment it is available.

## One ABI, two renderers

The contract interface lives in exactly one place: `ABI_ENDPOINTS` in
`lib/constants.ts`.

- The in-app `DocsTab` maps over that array directly.
- The [documentation site](./contract-abi/) generates its table from the same
  file at build time, via `scripts/docs/abi-reference.mjs`.

Neither renderer owns a copy. If a method is added to the contract, it appears
in both places with no documentation edit, and it cannot appear in one and not
the other. `docs/contract-abi.md` holds only a placeholder marker for exactly
this reason; a hand-written table would be the failure mode the issue calls out.

## Styling

No CSS framework abstraction. Components pass inline `style` objects, with
shared values (`AMBER`, `BG1`, `BORDER`, `MONO`, …) imported from
`lib/constants.ts` and the handful of layout classes that need media queries
living in `globals.css`. Tailwind v4 is installed and its directives are
present, but the codebase does not currently use utility classes.

`MONO` is `var(--font-ibm-plex-mono), monospace` rather than the literal
string `"IBM Plex Mono"`, because `next/font` self-hosts the face and generates
its own family name — the literal no longer resolves.
