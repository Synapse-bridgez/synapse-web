# Feature flags

A kill-switch and gradual-rollout layer for the Synapse UI.

## Why this exists

Deploying a change to every user at once is the failure mode this is here to
avoid. A flag gives you two things the rest of the stack does not:

- **A runtime kill-switch.** `{"flags":{"tab.admin":{"value":false}}}` removes
  the admin tab for everyone within one polling interval, with no redeploy and
  no rollback. A rollback takes minutes and its own deploy; a flag takes seconds.
- **A gradual rollout.** `{"value":true,"percentage":5}` shows a change to 5% of
  visitors first, so a bad interaction is found by a fraction of the users
  instead of all of them.

## Layout

| File               | Contents                                                           |
| ------------------ | ------------------------------------------------------------------ |
| `types.ts`         | `FlagDefinition`, `FlagOverride`, `ResolvedFlag`. No runtime code. |
| `evaluate.ts`      | Pure resolution: precedence, bucketing, env-var naming.            |
| `remoteConfig.ts`  | Fetch, validate, and cache. The only module that touches network.  |
| `definitions.ts`   | The registry, plus the tab-gating helpers.                         |
| `FlagProvider.tsx` | React context, `useFlag`, `useFlags`.                              |
| `index.ts`         | Barrel.                                                            |

The split is the point. `evaluate.ts` is a pure function of its arguments, so
the entire precedence and bucketing story is testable without a browser, a
network, or React — and it runs identically on the server and the client, which
is what keeps hydration consistent.

## Declaring a flag

A flag is only ever evaluated if it is present in the `FLAGS` registry in
[`lib/flags/definitions.ts`](./definitions.ts). Evaluation lives in
[`lib/flags/evaluate.ts`](./evaluate.ts): `resolveFlag` looks each key up in
that registry, and `envVarFor` derives the build-time override name from the
entry's `key`. A key that is not in `FLAGS` is ignored, even if it appears in
the remote payload or in a `NEXT_PUBLIC_FEATURE_FLAG_<KEY>` env var.

There is no separate registration step — adding the entry to `FLAGS` _is_ the
registration. Add an entry to `FLAGS` in
[`lib/flags/definitions.ts`](./definitions.ts):

```ts
"transactions.bulk-actions": {
  key: "transactions.bulk-actions",
  description: "Multi-select and bulk-sign flows on the transactions tab.",
  valueType: "boolean",
  defaultValue: false,
  owner: "core",
},
```

The `key` field must match the object key exactly. `envVarFor` in
[`lib/flags/evaluate.ts`](./evaluate.ts) builds the env-var name from `key`
(`NEXT_PUBLIC_FEATURE_FLAG_<KEY>`, uppercased with non-alphanumerics replaced
by `_`), so a mismatch between the object key and `key` means the flag resolves
under one name and is overridden under another.

`valueType` declares the type of the flag's value (`"boolean"`, `"string"`, or
`"number"`), and `defaultValue` must match it. `evaluate.ts` returns a value of
that declared type. Remote payloads arrive as JSON, so string values are
coerced once in `remoteConfig.ts` (e.g. `"false"` → `false` for a boolean flag)
rather than at each call site.

### The default is the whole design

`defaultValue` is what runs when the remote config is unreachable _and_ there is
no last-known-good cache. Pick it so that a total failure of the flag system
leaves users in a state you would still be happy to ship:

- **A new capability is `false`.** Nothing appears until someone turns it on.
  The cost of forgetting is a feature that does not launch.
- **An already-shipped capability is `true`.** The flag exists only so it can be
  switched off without a deploy. If the admin RPC starts failing under load,
  you should not need a rollback to close the tab.

`tab.admin` and `tab.docs` are the second kind — they have shipped, and the flags
are kill-switches. `transactions.bulk-actions` is the first kind, and is the
worked example of a capability that cannot appear before it is enabled.

**Delete flags when they are done.** A registry of forty permanently-`true`
entries is indistinguishable from having no flags, and much harder to remove.

## Resolution order

Highest precedence first:

1. `remote.value` — runtime kill-switch, no redeploy.
2. `remote.percentage` — runtime rollout narrowing.
3. `NEXT_PUBLIC_FEATURE_FLAG_<KEY>` — build-time, for local dev and CI.
4. `registry.defaultValue` — the fail-safe.

A percentage only ever _narrows_ an already-on flag:

- `{ "value": true }` → on for everyone.
- `{ "value": true, "percentage": 5 }` → on for 5% of visitors.
- `{ "value": false }` → off for everyone, even alongside a stale percentage.
- `{ "percentage": 5 }` with `defaultValue: false` → still off. A percentage
  cannot conjure a feature that defaults off.

That last rule is deliberate: there must never be a way to enable a flag that
nobody explicitly turned on.

## Remote overrides

`FlagProvider` calls `loadFlags` ([`remoteConfig.ts`](./remoteConfig.ts)) once on
mount and again whenever `refresh()` is called; there is no polling timer. The
overrides it returns are passed to `resolveAll` ([`evaluate.ts`](./evaluate.ts)),
where a remote `value` beats both the `NEXT_PUBLIC_FEATURE_FLAG_<KEY>` env var
and `defaultValue`. Until the first load finishes there are no overrides, so
flags resolve from env, then default.

For example, with this payload and `NEXT_PUBLIC_FEATURE_FLAG_TAB_ADMIN=true`:

```json
{ "tab.admin": { "value": false } }
```

`tab.admin` is specified to resolve to:

```ts
{ key: "tab.admin", value: false, source: "remote", percentage: null, stale: false }
```

The remote `false` wins over the env `true` and the registry default of `true`.
`tab.docs` is not in the payload, so it keeps its env value or default.

**When the fetch fails** (network error, non-2xx status, invalid JSON, or the 5s
timeout), `loadFlags` does not reject. It returns the last cached overrides with
`stale: true`, whatever their age. Cached overrides rank exactly like fresh ones,
so they still beat env and default. With no cache there are no overrides, and
flags resolve from env, then default.

**When the payload has an unknown key**, that entry is dropped and the rest of
the payload still applies. A remote payload cannot create a flag: `resolveAll`
only walks the keys in `FLAGS`.

### Known gaps

The precedence above is what `evaluate.ts` implements, but `remoteConfig.ts` does
not currently deliver overrides to it:

- It imports `FLAG_DEFINITIONS`, which `definitions.ts` does not export. Any
  payload entry with a declared key throws, and is handled as a failed fetch.
- It does not unwrap a top-level `"flags"` object. `flags` is treated as an
  unknown key, so a wrapped payload produces no overrides.
- It reads `rollout` rather than `percentage`, so a remote percentage never
  reaches `evaluate.ts`.

Until these are fixed, use the env var or the registry default to change a flag.

## Bucketing

A visitor's position in a rollout is `bucketOf(flagKey, subjectId)`, an FNV-1a
hash in `[0, 100)`. Deterministic, which matters twice over:

- A visitor does not re-roll on every page load, so a 5% rollout does not look
  like a flickering feature.
- The server and the client compute the same answer, so there is no hydration
  mismatch on a percentage flag.

The flag key is mixed into the hash so that a visitor in the lucky 5% for one
flag is not automatically in the lucky 5% for every other flag. Without that, a
partial rollout leaks one cohort into every feature simultaneously and the first
incident becomes far harder to reason about.

The subject id is a random anonymous string in `localStorage`. It is not derived
from an IP address or a wallet address on purpose: a feature rollout is not worth
making visitors correlatable across sites, and nothing is sent anywhere — the id
only feeds a local hash.

## Failure behaviour

Every one of these is a test, not a hope:

| Situation                                  | Result                                      |
| ------------------------------------------ | ------------------------------------------- |
| Remote unreachable, cache present          | Cache is used, marked stale past the window |
| Remote unreachable, no cache               | Registry defaults                           |
| Remote 5xx / 404 / timeout (5s)            | Cache, else defaults                        |
| Body is not JSON (proxy error page)        | Cache, else defaults                        |
| `localStorage` throws (private browsing)   | Flags still evaluate, ephemeral subject     |
| `value` is the string `"true"`             | Entry ignored, flag keeps its default       |
| Undeclared flag key in payload             | Ignored                                     |
| Payload is a valid map with nothing usable | Treated as "no overrides", and cached       |

Two of these deserve emphasis.

**Last-known-good, not last-known.** An expired cache is still used. Expiring it
would mean a five-minute config-service outage silently switches off a feature
that is already live for some users — turning a flag outage into a product
outage. Cache staleness is surfaced in the footer instead.

**Clearing overrides must work.** A well-formed payload with no usable entries
resolves to "no overrides" rather than falling back to cache. Otherwise an
operator who removes the last override could never turn a flag off. Only
transport failures and structurally broken payloads fall back to cache.

## Using a flag

```tsx
const bulkActions = useFlag("transactions.bulk-actions");
return bulkActions ? <BulkActionBar /> : null;
```

`useFlag` outside a provider returns the registry default rather than throwing,
so a component can be unit-tested in isolation.

For a tab, gate the tab list rather than just the body — an invisible-but-active
tab is worse than a missing one. `visibleTabs` and `resolveActiveTab` in
`definitions.ts` handle this, including the case where a tab is switched off
_while the user is looking at it_, which would otherwise blank the content area.

## Configuration

| Variable                         | Purpose                                     |
| -------------------------------- | ------------------------------------------- |
| `NEXT_PUBLIC_FEATURE_FLAGS_URL`  | Config endpoint. Unset → registry defaults. |
| `NEXT_PUBLIC_FEATURE_FLAG_<KEY>` | Build-time override for one flag.           |

## Testing

```bash
npm run test:coverage
```

Coverage is scoped to `lib/flags/**` with an 85% threshold, enforced in CI. The
`index.ts` barrel and the type-only `types.ts` are excluded: neither contains
executable logic, so reporting them as 0% covered would be a misleading number.

## Adding a remote override for a percentage rollout

```json
{
  "flags": {
    "tab.admin": { "value": true, "percentage": 25 },
    "tab.docs": { "value": false }
  }
}
```

Point `NEXT_PUBLIC_FEATURE_FLAGS_URL` at wherever that JSON is served. The
payload is fetched from the browser, so it must be CORS-enabled for the app's
origin. Static file hosts (S3, GCS, GitHub Pages) are sufficient; no server-side
component is required. If the endpoint is slow, the 5s timeout gives up and the
cache takes over.
