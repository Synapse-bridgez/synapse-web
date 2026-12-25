"use client";

import { useReportWebVitals } from "next/web-vitals";

type ReportCallback = Parameters<typeof useReportWebVitals>[0];

type WebVitalsModule = typeof import("@/lib/telemetry/webVitals");

let webVitalsModule: Promise<WebVitalsModule> | null = null;

/**
 * Loads the telemetry code on the first metric rather than statically, so it
 * stays out of the initial chunk, and shares that load between metrics.
 */
function loadWebVitals(): Promise<WebVitalsModule> {
  webVitalsModule ??= import("@/lib/telemetry/webVitals");
  return webVitalsModule;
}

/**
 * Declared at module scope because `useReportWebVitals` re-subscribes whenever
 * the callback identity changes.
 */
const report: ReportCallback = (metric) => {
  void loadWebVitals()
    .then(({ sendWebVitalsMetric }) => sendWebVitalsMetric(metric))
    .catch(() => {
      // Best-effort: never break the page, and let the next metric retry the load.
      webVitalsModule = null;
    });
};

/** Reports Core Web Vitals to the telemetry module. */
export function WebVitalsReporter(): null {
  useReportWebVitals(report);
  return null;
}

export default WebVitalsReporter;
