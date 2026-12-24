"use client";

import { useEffect } from "react";

/** Path of the service worker script registered by the app shell. */
export const SERVICE_WORKER_PATH = "/sw.js";

/**
 * Registers /sw.js as the app's service worker.
 *
 * Rules:
 *  - No-op on browsers that don't support service workers — no warning, no
 *    error; offline support is best-effort.
 *  - Logs a clear warning on failure so a broken deploy is visible in the
 *    console instead of silently degrading.
 *  - Does not throw or block rendering under any circumstance.
 *  - Does not log on every successful registration — the happy path is silent.
 */
export function ServiceWorkerRegistrar(): null {
  useEffect(() => {
    // Guard: bail out silently on unsupported browsers (Safari < 11.1, some
    // older mobile browsers). The absence of the API is not an error.
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    navigator.serviceWorker.register(SERVICE_WORKER_PATH).catch((err: unknown) => {
      // Only warn — never throw. A failed SW registration means no offline
      // support, but the app keeps working from the network. The raw error
      // object is passed through (not just its message) so devtools can show
      // its type, stack and cause.
      const message = err instanceof Error ? err.message : String(err);
      console.warn(
        "[ServiceWorker] Registration failed. Offline support is unavailable.\n" +
          `  Script: ${SERVICE_WORKER_PATH}\n` +
          `  Reason: ${message}\n` +
          `  Check that ${SERVICE_WORKER_PATH} is reachable and that the page is served over HTTPS (or localhost).`,
        { scriptPath: SERVICE_WORKER_PATH, error: err }
      );
    });
  }, []);

  return null;
}
