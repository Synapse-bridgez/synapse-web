"use client";

import { useEffect } from "react";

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

    navigator.serviceWorker.register("/sw.js").catch((err: unknown) => {
      // Only warn — never throw. A failed SW registration means no offline
      // support, but the app keeps working from the network.
      const message = err instanceof Error ? err.message : String(err);
      console.warn(
        "[ServiceWorker] Registration failed. Offline support is unavailable.\n" +
          `  Reason: ${message}\n` +
          "  Check that /sw.js is reachable and that the page is served over HTTPS (or localhost).",
      );
    });
  }, []);

  return null;
}
