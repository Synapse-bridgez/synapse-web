import React from "react";
import { render, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ServiceWorkerRegistrar } from "./ServiceWorkerRegistrar";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function setupSW(registerImpl: () => Promise<unknown>) {
  Object.defineProperty(navigator, "serviceWorker", {
    value: { register: vi.fn(registerImpl) },
    configurable: true,
    writable: true,
  });
}

function removeSW() {
  // Simulate an unsupported browser by removing the API entirely.
  const nav = navigator as Record<string, unknown>;
  delete nav["serviceWorker"];
}

function renderRegistrar() {
  return render(<ServiceWorkerRegistrar />);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("ServiceWorkerRegistrar", () => {
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders nothing (returns null)", () => {
    setupSW(() => Promise.resolve({} as ServiceWorkerRegistration));
    const { container } = renderRegistrar();
    expect(container.firstChild).toBeNull();
  });

  it("calls navigator.serviceWorker.register with /sw.js", async () => {
    const register = vi.fn(() => Promise.resolve({} as ServiceWorkerRegistration));
    setupSW(register);

    await act(async () => {
      renderRegistrar();
    });

    expect(register).toHaveBeenCalledWith("/sw.js");
  });

  it("does NOT warn on a successful registration", async () => {
    setupSW(() => Promise.resolve({} as ServiceWorkerRegistration));

    await act(async () => {
      renderRegistrar();
    });

    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("logs a warning that includes the error message when registration fails", async () => {
    setupSW(() => Promise.reject(new Error("Failed to fetch /sw.js")));

    await act(async () => {
      renderRegistrar();
    });

    expect(warnSpy).toHaveBeenCalledOnce();
    const [msg] = warnSpy.mock.calls[0]!;
    expect(msg).toMatch(/ServiceWorker/i);
    expect(msg).toMatch(/Failed to fetch \/sw\.js/);
  });

  it("passes the original error object and the script path to console.warn", async () => {
    const error = new DOMException("Failed to register a ServiceWorker", "SecurityError");
    setupSW(() => Promise.reject(error));

    await act(async () => {
      renderRegistrar();
    });

    expect(warnSpy).toHaveBeenCalledOnce();
    const [msg, details] = warnSpy.mock.calls[0]!;
    expect(msg).toContain("/sw.js");
    expect(details).toEqual({ scriptPath: "/sw.js", error });
    // Same reference, not a copy or a string, so devtools can expand it.
    expect((details as { error: unknown }).error).toBe(error);
  });

  it("includes a human-readable hint about HTTPS in the warning", async () => {
    setupSW(() => Promise.reject(new Error("SecurityError")));

    await act(async () => {
      renderRegistrar();
    });

    const [msg] = warnSpy.mock.calls[0]!;
    expect(msg).toMatch(/HTTPS/i);
  });

  it("handles a non-Error rejection gracefully", async () => {
    // Some browsers reject with a plain string rather than an Error object.
    setupSW(() => Promise.reject("quota exceeded"));

    await act(async () => {
      renderRegistrar();
    });

    expect(warnSpy).toHaveBeenCalledOnce();
    const [msg] = warnSpy.mock.calls[0]!;
    expect(msg).toMatch(/quota exceeded/);
  });

  it("does nothing (no warn, no throw) when serviceWorker is not in navigator", async () => {
    removeSW();

    await expect(
      act(async () => {
        renderRegistrar();
      })
    ).resolves.not.toThrow();

    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("registers only once even if the component re-renders", async () => {
    const register = vi.fn(() => Promise.resolve({} as ServiceWorkerRegistration));
    setupSW(register);

    const { rerender } = renderRegistrar();
    await act(async () => {
      rerender(<ServiceWorkerRegistrar />);
    });

    // useEffect with [] dependency runs only once.
    expect(register).toHaveBeenCalledTimes(1);
  });
});
