/**
 * The app's validated configuration, resolved once.
 *
 * Import this instead of reading `process.env` directly. Every `NEXT_PUBLIC_*`
 * read in the codebase goes through `lib/config/env.ts`, so a malformed value or
 * a network/RPC mismatch is reported once, with an actionable message, instead of
 * showing up later as a dashboard silently rendering the wrong chain's data.
 *
 * Scope boundary, stated explicitly because it is easy to get wrong: this app
 * has **no server-side secrets**. Every variable in the schema is `NEXT_PUBLIC_*`
 * (or a platform build variable), and `NEXT_PUBLIC_*` values are inlined into the
 * shipped JavaScript bundle. Nothing in `.env*` should ever hold a credential.
 *
 * ## Public API contract
 *
 * Only the exports listed below are public API. They are stable and may be
 * relied on by any in-repo consumer; changing their shape is a breaking change
 * and must be called out in review.
 *
 * Public exports:
 * - `appConfig` — the eagerly-resolved, validated config object.
 * - `getAppConfig()` — the memoised accessor for the same config.
 * - `AppConfig` — the type of the resolved config.
 * - `Env` — the type of the validated environment variables.
 *
 * Everything else re-exported from this module (see the "Internal" group at the
 * bottom) is an implementation detail of the config layer. It stays exported so
 * in-repo code can use it, but it is **not** part of the public surface and may
 * change or disappear without notice. Do not import internals from new code;
 * prefer `appConfig` / `getAppConfig()`.
 */

import { assertRequiredEnv, readConfig, resolveNetwork, resolveRpcUrl, type Env } from "./env";

// Fail fast at module load: a fresh clone with placeholder values in `.env`
// should report the offending variable (and the example file it came from)
// immediately, rather than booting and failing later inside a Soroban call.
// Only required variables throw, so `next build` in CI with optional vars
// intentionally unset keeps passing.
assertRequiredEnv();

/**
 * Public API: the shape of the validated config returned by `appConfig` and
 * `getAppConfig()`.
 */
export interface AppConfig {
  /**
   * Required: the validated environment. `NEXT_PUBLIC_NETWORK` must be set, and
   * `NEXT_PUBLIC_CONTRACT_ID` too in production; every other key is optional.
   */
  env: Env;
  /** Optional (`NEXT_PUBLIC_SOROBAN_RPC_URL`): falls back to the network's canonical RPC endpoint. */
  rpcUrl: string;
  /**
   * Required in production, optional in development (`NEXT_PUBLIC_CONTRACT_ID`):
   * a production build throws without it; in development it is `undefined` and the
   * app uses mock data.
   */
  contractId: string | undefined;
  /** Required (`NEXT_PUBLIC_NETWORK`): importing this module throws if it is missing or a placeholder. */
  network: ReturnType<typeof resolveNetwork>;
  /** Optional (`NEXT_PUBLIC_SITE_URL`): falls back to `https://$VERCEL_URL`, then `undefined`. */
  siteUrl: string | undefined;
}

function build(): AppConfig {
  const env = readConfig();
  return {
    env,
    rpcUrl: resolveRpcUrl(env),
    contractId: env.NEXT_PUBLIC_CONTRACT_ID,
    network: resolveNetwork(env),
    siteUrl: env.NEXT_PUBLIC_SITE_URL ?? (env.VERCEL_URL ? `https://${env.VERCEL_URL}` : undefined),
  };
}

let cached: AppConfig | undefined;

/**
 * Public API: the validated config.
 *
 * Required variables must be set or this throws; optional ones fall back as
 * documented on each `AppConfig` field.
 *
 * Memoised: the environment cannot change within a process, and re-parsing per
 * import site would re-run the same validation several times.
 *
 * Throws a `ConfigError` listing every problem at once when configuration is
 * invalid. In practice `next.config.ts` has already validated this at build
 * time, so a throw here means the build check was bypassed.
 */
export function getAppConfig(): AppConfig {
  cached ??= build();
  return cached;
}

/**
 * Public API: eagerly-resolved config for module-scope constants.
 *
 * Required variables must be set or importing this module throws; optional ones
 * fall back as documented on each `AppConfig` field.
 *
 * Convenient at import time, which is where the existing call sites need it
 * (`const RPC_URL = appConfig.rpcUrl`). The tradeoff is that this validates on
 * first import rather than on first use — intentional here, so a bad config
 * surfaces immediately instead of at the moment some component happens to read
 * it.
 */
export const appConfig: AppConfig = getAppConfig();

export type {
  /**
   * Public API: the validated environment variables, keyed by name.
   *
   * Required: `NEXT_PUBLIC_NETWORK` always, `NEXT_PUBLIC_CONTRACT_ID` in production.
   * Every other key is optional and `undefined` when unset.
   */
  Env,
} from "./env";

// ---------------------------------------------------------------------------
// Internal — not public API.
//
// These are re-exported for in-repo use by the config layer and its tests.
// They are implementation details: their shape may change or they may be
// removed without notice. New code should import `appConfig` / `getAppConfig()`
// instead of reaching for these.
// ---------------------------------------------------------------------------

export {
  /** Needs no env value: the error thrown when validation fails, listing every problem. */
  ConfigError,
  /** Needs no env value: static metadata for each supported network. */
  NETWORKS,
  /** Reports a missing required value in `errors` instead of throwing; an unset network defaults to testnet. */
  loadConfig,
  /** Throws `ConfigError` when a required value is missing; an unset network defaults to testnet. */
  readConfig,
  /** Required `NEXT_PUBLIC_NETWORK`: read from an already validated `Env`, so there is no fallback here. */
  resolveNetwork,
  /** Optional `NEXT_PUBLIC_SOROBAN_RPC_URL`: falls back to the network's canonical endpoint. */
  resolveRpcUrl,
} from "./env";
export type {
  /** Required: the allowed values of `NEXT_PUBLIC_NETWORK` (`testnet`, `futurenet` or `local`). */
  NetworkId,
} from "./env";
