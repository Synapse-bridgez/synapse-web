---
title: Getting started
description: Run Synapse Core locally, configure it, and understand the mock-data fallback.
order: 2
---

## Prerequisites

Use Node 20, the version pinned in [`.nvmrc`](../.nvmrc):

```bash
nvm install && nvm use   # reads .nvmrc
```

To check your toolchain, run `node scripts/check-toolchain.mjs`. If your Node
version does not match `.nvmrc`, it exits non-zero and prints the required
version, the version it detected, and a hint to run `nvm use`. CI runs the same
check; the npm scripts do not run it for you.

## Run it locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The app starts on the
**dashboard** tab with mock data, so there is nothing to configure before you
can click around.

## Configuration

Copy `.env.example` to `.env.local` and fill in the values you need:
Start by copying the example file for your environment:

```bash
cp .env.example .env.local
```

Then fill in the required values. Required variables are validated at startup
by `lib/config/env.ts` (called from `lib/config/index.ts`), so `npm run dev`
fails immediately if a required variable is missing or still holds a
placeholder value from the example file. The error names the offending key and
the `.env*.example` file it came from, for example:

```
Missing or placeholder environment variable: NEXT_PUBLIC_CONTRACT_ID
(see .env.example)
```

Copy the example file, replace the placeholder with a real value, and restart
`npm run dev`. Optional variables may be left unset — `next build` in CI does
not require them.

With no environment set, the dashboard renders `lib/mock-data.ts`; with a
wallet connected and a contract ID set, live RPC reads and signed transactions
take over.

```bash
cp .env.example .env.local
```

`lib/config/env.ts` validates the environment at build and startup time. In
development every variable is optional and falls back to a sensible default, so
the dashboard renders `lib/mock-data.ts` with no environment set; with a wallet
connected and a contract ID set, live RPC reads and signed transactions take
over. In production the variables marked **required** below must be set — if
one is missing, the build or server start fails immediately with a per-key
error from `lib/config/env.ts` naming the missing variable and how to fix it.

| Variable                      | Required in production | Purpose                                                               |
| ----------------------------- | ---------------------- | --------------------------------------------------------------------- |
| `NEXT_PUBLIC_CONTRACT_ID`     | No                     | The deployed Soroban contract. Absent → mock data, read-only disabled |
| `NEXT_PUBLIC_SOROBAN_RPC_URL` | No                     | RPC endpoint. Defaults to `https://soroban-testnet.stellar.org`       |
| `NEXT_PUBLIC_SITE_URL`        | No                     | Canonical origin used for metadata. Falls back to `VERCEL_URL`        |

All three are `NEXT_PUBLIC_*`, so they are inlined into the client bundle at
build time. Never put a secret in one.

## Mock data as fallback

`lib/mock-data.ts` exports the baseline every tab renders when no wallet is
connected or `NEXT_PUBLIC_CONTRACT_ID` is not configured:

| Export               | Used by                                                                        |
| -------------------- | ------------------------------------------------------------------------------ |
| `MOCK_TXS`           | `useLiveTransactions` baseline (stat cards, pipeline, tables)                  |
| `MOCK_CONTRACT_INFO` | `useLiveContractInfo` baseline (address, admin, relay_signer, health, version) |

Once a wallet is connected and a contract is configured, live RPC events and
reads take over. The merge happens in
[architecture](./architecture/#mock-data-and-the-live-path).

## Scripts

```bash
npm run dev          # Development server with hot reload
npm run build        # Production build
npm run start        # Serve the production build
npm run lint         # ESLint
npm run typecheck    # Type-check without emitting
npm run test         # Unit + component suite, once
npm run test:unit    # Same suite; the name the pre-push hook uses
npm run test:watch   # Unit + component suite, watch mode
npm run format       # Prettier (writes)
npm run format:check # Prettier (check)
npm run release:dry  # Preview the next release without publishing
npm run release      # Cut a release (CI use only)
```

The E2E suite and the documentation site have no npm script. Run them directly:

```bash
npx playwright install chromium              # One-time: download the browser
npx playwright test                          # E2E suite, in Chromium
node scripts/docs/build.mjs --out docs-dist  # Build this documentation site
```

`npm run build` prerenders every route: the app has no server component that
needs a request, so the dashboard is a fully static artifact.

## Building the documentation site

The site you are reading is built from the `docs/` directory in this repository:

```bash
node scripts/docs/build.mjs --out docs-dist
```

Output lands in `docs-dist/`, which is gitignored. `--base` sets the path prefix
for deployments under a sub-path:

```bash
node scripts/docs/build.mjs --out docs-dist --base /synapse-web/
```

See [contributing](./contributing/#documentation-site) for how the ABI reference
stays in sync with the code.
