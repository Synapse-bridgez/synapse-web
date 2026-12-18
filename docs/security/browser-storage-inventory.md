# Browser storage inventory

Browser storage is script-readable and must contain only public or low-sensitivity UI state. Private
keys, wallet recovery material, authentication/session tokens, signatures, and unsubmitted signing
payloads are prohibited.

| Key / database | Backend | Classification | Value shape | TTL / eviction | Sensitive data | Contents / owner |
|---|---|---|---|---|---|---|
| `handsoff.addressBook.v1` | localStorage | Public user data | JSON array of `{ address, label }` | None | No | Public Stellar addresses and bounded labels (`lib/wallet/addressBook.ts`) |
| `synapse-transactions-saved-views` | localStorage | UI preference | JSON `{ version: 1, views: [...] }` | None | No | View IDs, bounded names, and transaction query filters (`lib/filters/savedViews.ts`) |
| caller-provided draft key | localStorage | Public form draft | JSON `{ values, savedAt }` | Default 24h TTL, checked against `savedAt` on read | No | Admin public addresses and parameters only (`lib/forms/useDraftPersistence.ts`) |
| dashboard layout key | localStorage | UI preference | JSON layout object | None | No | Widget order and visibility (`lib/dashboard/layoutPreferences.ts`) |
| `synapse-selected-wallet-id` | localStorage | Public identifier | String wallet ID | None | No | Selected public wallet ID (`lib/wallet/storage.ts`) |
| `synapse_wallet_sync_event` | localStorage | Ephemeral public state | JSON event payload | None | No | Cross-tab wallet connection state (`lib/wallet/sync.ts`) |
| `synapse-selected-contract` | localStorage | Public identifier | String contract ID | None | No | Selected contract ID (`lib/soroban/contractSelection.ts`) |
| `synapse-tracked-contracts` | localStorage | Public user data | JSON array of `{ id, label }` | None | No | Public contract IDs and labels (`lib/soroban/contractSelection.ts`) |
| `soroban-event-cursor:<contract>` | localStorage | Public chain state | String cursor | None | No | Last processed public event cursor |
| feature-flag subject/config keys | localStorage | Anonymous configuration | String subject ID / JSON overrides | None | No | Random subject ID and validated public flag overrides (`lib/flags`) |
| theme key | localStorage | UI preference | String (`light` / `dark`) | None | No | Light/dark theme (`components/Shell.tsx`) |
| onboarding completion key | localStorage | UI preference | Boolean string | None | No | Guided-tour completion boolean |
| `handsoff-tx-cache` (object store `transactions`, index `by_timestamp`) | IndexedDB | Public chain data | Public transaction records | LRU retention cap of 5000 entries, least-recently-used evicted first | No | Public transaction records (`lib/storage/txCache.ts`) |

No `sessionStorage` keys are currently written by the wallet, cache, draft, or saved-view modules.

## Clearing browser storage

- **localStorage:** clear individual keys with `localStorage.removeItem('<key>')`, or wipe all app state
  with `localStorage.clear()` (this also removes unrelated keys on the same origin).
- **sessionStorage:** no app keys are written today; `sessionStorage.clear()` clears any transient
  entries for the origin.
- **IndexedDB:** delete the transaction cache database with
  `indexedDB.deleteDatabase('handsoff-tx-cache')`, or clear the `transactions` object store from the
  browser's developer tools.

There are no file uploads or user-served assets. Static files are build-owned and Next.js assigns
their MIME types; every response also receives `X-Content-Type-Options: nosniff`.
