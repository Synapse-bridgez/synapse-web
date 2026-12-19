"use client";

import { useState, useEffect, useCallback } from "react";

export interface ExtensionCheckResult {
  freighter: boolean;
  xbull: boolean;
  albedo: boolean;
  hasAny: boolean;
  probeErrors?: Record<string, string>;
  probeFailed?: boolean;
}

type WalletWindow = Window & {
  freighterApi?: unknown;
  freighter?: unknown;
  xBull?: unknown;
  xbull?: unknown;
  xBullWallet?: unknown;
  albedo?: unknown;
  stellar?: { freighter?: unknown; xbull?: unknown };
};

const reportedProbeFailures = new Set<string>();

interface ProbeOutcome {
  available: boolean;
  error?: string;
}

/**
 * Runs a single wallet probe. A provider whose injected property throws (e.g. a
 * throwing getter) counts as "not available" and is logged once, so it cannot
 * abort detection for the other wallets. The thrown error message is also
 * returned so callers can distinguish a probe failure from a missing wallet.
 */
function probeWallet(name: string, probe: () => unknown): ProbeOutcome {
  try {
    return { available: Boolean(probe()) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!reportedProbeFailures.has(name)) {
      reportedProbeFailures.add(name);
      console.warn(`Wallet detection probe for ${name} threw; treating it as unavailable.`, error);
    }
    return { available: false, error: message };
  }
}

/**
 * Checks if a specific wallet extension is injected into the global window object.
 */
export function checkInstalledExtensions(): ExtensionCheckResult {
  if (typeof window === "undefined") {
    return {
      freighter: false,
      xbull: false,
      albedo: false,
      hasAny: false,
    };
  }

  const win = window as WalletWindow;
  const probeErrors: Record<string, string> = {};

  // Freighter detection
  const freighterOutcome = probeWallet(
    "freighter",
    () => win.freighterApi || win.freighter || (win.stellar && win.stellar.freighter)
  );
  if (freighterOutcome.error !== undefined) {
    probeErrors.freighter = freighterOutcome.error;
  }

  // xBull detection
  const xbullOutcome = probeWallet(
    "xbull",
    () => win.xBull || win.xbull || win.xBullWallet || (win.stellar && win.stellar.xbull)
  );
  if (xbullOutcome.error !== undefined) {
    probeErrors.xbull = xbullOutcome.error;
  }

  // Albedo detection
  const albedoOutcome = probeWallet("albedo", () => win.albedo);
  if (albedoOutcome.error !== undefined) {
    probeErrors.albedo = albedoOutcome.error;
  }

  const freighter = freighterOutcome.available;
  const xbull = xbullOutcome.available;
  const albedo = albedoOutcome.available;
  const hasAny = freighter || xbull || albedo;
  const probeFailed = Object.keys(probeErrors).length > 0;

  return {
    freighter,
    xbull,
    albedo,
    hasAny,
    ...(probeFailed ? { probeErrors, probeFailed } : { probeFailed: false }),
  };
}

/**
 * Hook to monitor wallet extension installation state, re-checking on tab focus and visibility change.
 */
export function useWalletExtensionDetection() {
  const [result, setResult] = useState<ExtensionCheckResult>({
    freighter: false,
    xbull: false,
    albedo: false,
    hasAny: false,
    probeFailed: false,
  });
  const [checked, setChecked] = useState(false);

  const recheck = useCallback(() => {
    const res = checkInstalledExtensions();
    setResult(res);
    setChecked(true);
    return res;
  }, []);

  useEffect(() => {
    recheck();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        recheck();
      }
    };

    const handleFocus = () => {
      recheck();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [recheck]);

  return {
    ...result,
    checked,
    recheck,
  };
}