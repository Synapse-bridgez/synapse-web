import { resolveFlag } from "./evaluate";
import type { FlagDefinition, FlagOverride, ResolvedFlag } from "./types";

export * from "./types";
export { fnv1a, bucketOf, isInRollout, envVarFor, resolveFlag, resolveAll } from "./evaluate";

/**
 * Arguments of the public `evaluate`.
 *
 * Spelled out here rather than derived from the internals of `./evaluate`, so
 * an incompatible change there is a type error in this file instead of a silent
 * change to the public surface.
 */
export interface EvaluateArgs {
  /** The flag to resolve, normally an entry from `FLAGS`. */
  readonly flag: FlagDefinition;
  /** Stable per-visitor id, used to bucket percentage rollouts. */
  readonly subjectId: string;
  /** Validated remote override, if any. */
  readonly remote?: FlagOverride | undefined;
  /** Raw build-time env value, if any. */
  readonly env?: string | undefined;
  /** Set when `remote` came from a stale cache. */
  readonly stale?: boolean;
}

/** Resolve one flag. The public, named-argument form of `resolveFlag`. */
export function evaluate({ flag, ...options }: EvaluateArgs): ResolvedFlag {
  return resolveFlag(flag, options);
}

export {
  CACHE_KEY,
  FRESHNESS_WINDOW_MS,
  DEFAULT_TIMEOUT_MS,
  validateRemoteFlags,
  parseRemoteFlags,
  readCache,
  writeCache,
  loadFlags,
  type RemoteFlags,
  type LoadResult,
  type LoadOptions,
} from "./remoteConfig";
export {
  FLAGS,
  REGISTRY,
  FLAG_KEYS,
  TAB_FLAGS,
  visibleTabs,
  resolveActiveTab,
  type FlagKey,
} from "./definitions";
export {
  FlagProvider,
  useFlag,
  useFlags,
  type FlagContextValue,
  type FlagProviderProps,
} from "./FlagProvider";
