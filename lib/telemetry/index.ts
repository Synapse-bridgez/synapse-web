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

/** Event emitted when a Web Vital measurement exceeds its budget. */
export const WEB_VITALS_BUDGET_EXCEEDED_EVENT = "web_vitals.budget_exceeded";

let transportWarningEmitted = false;

type TelemetryProvider = (error: unknown, context: Record<string, unknown>) => void;

type MetricProvider = (metric: unknown, context: Record<string, unknown>) => void;

let provider: TelemetryProvider | null = null;
let metricProvider: MetricProvider | null = null;

/** Whether the current environment is local development. */
export function isDevelopment(): boolean {
  return typeof process !== "undefined" && !!process.env && process.env.NODE_ENV === "development";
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

/** Registers (or clears, with `null`) the metric transport. */
export function setMetricProvider(next: MetricProvider | null): void {
  metricProvider = next;
}

/** Resets the transport failure counter and one-shot warning state. */
export function resetTransportFailures(): void {
  transportFailureCount = 0;
  transportWarningEmitted = false;
}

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

/**
 * Emits a named operational event (non-error) to the console in dev, or to the
 * registered transport in production. Used for structured log lines such as
 * RPC probe failures and recoveries.
 *
 * Fire-and-forget — never throws.
 */
export function logEvent(
  eventName: string,
  context: Record<string, unknown> = {},
): void {
  const scrubbed = scrubContext(context);

  if (process.env.NODE_ENV !== "production") {
    // Always log in non-production environments so operators running locally
    // can see probe failures without enabling full telemetry.
    console.warn(`[telemetry] ${eventName}`, scrubbed);
    return;
  }

  if (!isTelemetryEnabled()) return;

  if (!provider) {
    console.warn(`[telemetry] ${eventName}`, scrubbed);
    return;
  }

  try {
    provider(eventName, scrubbed);
  } catch {
    // Never let telemetry reporting throw.
  }
}

/**
 * Emits a structured warning-level log line. Thin wrapper over `logEvent` that
 * tags the entry with `level: "warn"` so sinks can filter by severity.
 *
 * Fire-and-forget — never throws.
 */
export function logWarning(
  eventName: string,
  context: Record<string, unknown> = {},
): void {
  logEvent(eventName, { level: "warn", ...context });
}

/**
 * Emits a structured debug-level log line. Thin wrapper over `logEvent` that
 * tags the entry with `level: "debug"` so healthy dependency checks stay quiet
 * at info level while remaining observable when debug logging is enabled.
 *
 * Fire-and-forget — never throws.
 */
export function logDebug(
  eventName: string,
  context: Record<string, unknown> = {},
): void {
  logEvent(eventName, { level: "debug", ...context });
}

/**
 * Structured logger facade over `logEvent`, tagging each entry with its level.
 * Fire-and-forget: never throws.
 */
export const logger = {
  debug: logDebug,
  info: (eventName: string, context: Record<string, unknown> = {}): void =>
    logEvent(eventName, { level: "info", ...context }),
  warn: logWarning,
};

/**
 * Report a web vitals metric to the telemetry provider.
 */
export function reportWebVital(metric: {
  name: string;
  value: number;
  rating?: string;
  id?: string;
}): void {
  if (!isTelemetryEnabled()) return;

  const scrubbed = scrubContext(metric as unknown as Record<string, unknown>);

  const metricProvider = getMetricProvider();
  if (metricProvider) {
    try {
      metricProvider(metric, scrubbed);
    } catch (err) {
      surfaceTransportFailure(err);
    }
    return;
  }

  if (!provider) {
    console.info("[telemetry] web vital", scrubbed);
    return;
  }

  try {
    provider(metric, scrubbed);
  } catch (err) {
    surfaceTransportFailure(err);
  }
}

/**
 * Increment a named counter metric, optionally tagged for dashboard splitting.
 *
 * Follows the same fire-and-forget semantics as `reportWebVital`: never throws,
 * and falls back to a console line when no metric transport is registered.
 */
export function incrementCounter(
  name: string,
  tags: Record<string, string> = {},
): void {
  if (!isTelemetryEnabled()) return;

  const scrubbedTags = scrubContext(tags) as Record<string, string>;

  const metricProvider = getMetricProvider();
  if (metricProvider) {
    try {
      metricProvider({ name, value: 1, tags: scrubbedTags });
    } catch (err) {
      surfaceTransportFailure(err);
    }
    return;
  }

  console.info("[telemetry] counter", name, scrubbedTags);
}
