/**
 * Lightweight telemetry facade.
 *
 * Telemetry must never break the app: every entry point is fire-and-forget and
 * swallows its own failures. Transport rejections are counted and surfaced once
 * (console warning in dev, a single Sentry breadcrumb in prod) so a misconfigured
 * endpoint is noticeable without per-event spam.
 */

const SENSITIVE_KEY_PATTERNS = [
  "privatekey",
  "secret",
  "signedxdr",
  "password",
  "auth",
  "token",
  "mnemonic",
];

const MAX_SCRUB_DEPTH = 5;

/** Number of transport failures observed since the last reset. */
export let transportFailureCount = 0;

/** Failures required before the one-shot warning is surfaced. */
export const TRANSPORT_FAILURE_THRESHOLD = 3;

let transportWarningEmitted = false;

/**
 * Whether the current environment is local development.
 */
export function isDevelopment(): boolean {
  return typeof process !== "undefined" && !!process.env && process.env.NODE_ENV === "development";
}

/**
 * Report an unhandled error to the telemetry provider.
 *
 * This is a no-op in local development. Only unhandled crashes should call
 * this; handled/expected errors are out of scope.
 */
export function reportError(error: unknown, context: TelemetryContext = {}): void {
  if (!isTelemetryEnabled()) {
    return;
  }

  const scrubbed = scrubContext(context as Record<string, unknown>);

  // Provider-agnostic dispatch. When a browser SDK (e.g. Sentry) is wired up,
  // it can be attached here without changing any call sites.
  const provider = getProvider();
  if (provider) {
    provider(error, scrubbed);
    return;
  }

  // Fallback: surface to the console so errors are not silently dropped when
  // no provider is configured in a non-development environment.
  console.error("[telemetry] unhandled error", error, scrubbed);
}

/**
 * Capture an exception for the telemetry provider (e.g. Sentry).
 *
 * Reuses the scrubbing and fire-and-forget semantics of `reportError`, and
 * accepts optional `componentStack` / `tab` context so render errors can be
 * attributed to the crashing tab.
 */
export function captureException(
  error: unknown,
  context: TelemetryContext & { componentStack?: string; tab?: string } = {},
): void {
  reportError(error, context);
}

/**
 * Report a web vitals metric to the telemetry provider.
 *
 * Kept in this module so the reporter can load it lazily via dynamic import,
 * keeping alert rules and transport out of the initial bundle.
 */
export function reportWebVital(metric: {
  name: string;
  value: number;
  rating?: string;
  id?: string;
}): void {
  if (!isTelemetryEnabled()) {
    return;
  }

  const scrubbed = scrubContext(metric as unknown as Record<string, unknown>);

  const provider = getProvider();
  if (provider) {
    provider(metric, scrubbed);
    return;
  }

  console.info("[telemetry] web vital", scrubbed);
}

type TelemetryProvider = (error: unknown, context: Record<string, unknown>) => void;
type MetricProvider = (name: TelemetryMetricName, context: Record<string, unknown>) => void;

let provider: TelemetryProvider | null = null;
let metricProvider: MetricProvider | null = null;

function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  return SENSITIVE_KEY_PATTERNS.some((pattern) => lower.includes(pattern));
}

/**
 * Recursively strips sensitive keys from a telemetry context object.
 * Returns a new object; the input is never mutated.
 */
export function scrubContext(
  context: Record<string, unknown>,
  depth = 0,
): Record<string, unknown> {
  if (depth >= MAX_SCRUB_DEPTH) return {};

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(context)) {
    if (isSensitiveKey(key)) continue;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      out[key] = scrubContext(value as Record<string, unknown>, depth + 1);
    } else {
      out[key] = value;
    }
  }
  return out;
}

/** Whether telemetry reporting is enabled for the current environment. */
export function isTelemetryEnabled(): boolean {
  if (process.env.NODE_ENV === "development") return false;
  return process.env.NEXT_PUBLIC_TELEMETRY_DISABLED !== "true";
}

/** Registers (or clears, with `null`) the telemetry transport. */
export function setTelemetryProvider(next: TelemetryProvider | null): void {
  provider = next;
}

/** Resets the transport failure counter and one-shot warning state. */
export function resetTransportFailures(): void {
  transportFailureCount = 0;
  transportWarningEmitted = false;
}

function surfaceTransportFailure(error: unknown): void {
  transportFailureCount += 1;
  if (transportWarningEmitted) return;
  if (transportFailureCount < TRANSPORT_FAILURE_THRESHOLD) return;

  transportWarningEmitted = true;

  if (process.env.NODE_ENV === "development") {
    console.warn(
      `[telemetry] transport failed ${transportFailureCount} times; dropping events`,
      error,
    );
    return;
  }

  // Production: emit a single Sentry breadcrumb rather than a full event.
  try {
    const sentry = (
      globalThis as {
        Sentry?: { addBreadcrumb?: (b: Record<string, unknown>) => void };
      }
    ).Sentry;
    sentry?.addBreadcrumb?.({
      category: "telemetry",
      level: "warning",
      message: `telemetry transport failed ${transportFailureCount} times`,
    });
  } catch {
    // Never let telemetry reporting throw.
  }
}

/**
 * Reports an error to the registered transport. Fire-and-forget: never throws,
 * even if the transport rejects or throws synchronously.
 */
export function reportError(
  error: unknown,
  context: Record<string, unknown> = {},
): void {
  if (!isTelemetryEnabled()) return;

  const scrubbed = scrubContext(context);

  if (!provider) {
    console.error("[telemetry] unhandled error", error, scrubbed);
    return;
  }

  try {
    const result = provider(error, scrubbed);
    if (result && typeof (result as Promise<void>).catch === "function") {
      (result as Promise<void>).catch(surfaceTransportFailure);
    }
  } catch (err) {
    surfaceTransportFailure(err);
  }
}

/**
 * Captures an exception through the registered transport, preserving the
 * component stack and tab context for render errors. Fire-and-forget: never
 * throws.
 */
export function captureException(
  error: unknown,
  context: Record<string, unknown> = {},
): void {
  reportError(error, context);
}

function getMetricProvider(): MetricProvider | null {
  return metricProvider;
}
