import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  getMetricRating,
  shouldSample,
  sendWebVitalsMetric,
  type WebVitalsMetric,
} from "./webVitals";
import * as telemetry from "./index";

describe("Core Web Vitals Telemetry Suite", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("getMetricRating Thresholds", () => {
    it("evaluates LCP correctly", () => {
      expect(getMetricRating("LCP", 2000)).toBe("good");
      expect(getMetricRating("LCP", 3200)).toBe("needs-improvement");
      expect(getMetricRating("LCP", 4500)).toBe("poor");
    });

    it("evaluates INP correctly", () => {
      expect(getMetricRating("INP", 150)).toBe("good");
      expect(getMetricRating("INP", 350)).toBe("needs-improvement");
      expect(getMetricRating("INP", 600)).toBe("poor");
    });

    it("evaluates CLS correctly", () => {
      expect(getMetricRating("CLS", 0.05)).toBe("good");
      expect(getMetricRating("CLS", 0.18)).toBe("needs-improvement");
      expect(getMetricRating("CLS", 0.35)).toBe("poor");
    });
  });

  describe("shouldSample", () => {
    it("always samples when sampleRate is 1.0", () => {
      expect(shouldSample(1.0)).toBe(true);
    });

    it("never samples when sampleRate is 0.0", () => {
      expect(shouldSample(0.0)).toBe(false);
    });

    it("evaluates deterministic random values", () => {
      expect(shouldSample(0.5, () => 0.4)).toBe(true);
      expect(shouldSample(0.5, () => 0.6)).toBe(false);
    });
  });

  describe("budget breaches (#681)", () => {
    const config = { endpoint: "/api/telemetry/vitals", sampleRate: 1.0 };

    beforeEach(() => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response()));
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("sends one event with the metric name, value and budget when over budget", () => {
      const logEvent = vi.spyOn(telemetry, "logEvent").mockImplementation(() => {});
      sendWebVitalsMetric({ id: "v1", name: "LCP", value: 3200.5 }, config);

      expect(logEvent).toHaveBeenCalledTimes(1);
      expect(logEvent).toHaveBeenCalledWith(telemetry.WEB_VITALS_BUDGET_EXCEEDED_EVENT, {
        metric: "LCP",
        value: 3200.5,
        budget: 2500,
      });
    });

    it.each([
      ["within budget", "LCP", 2100],
      ["exactly on budget", "CLS", 0.1],
      ["without a budget", "custom-metric", 99_999],
    ])("sends no event for a metric %s", (_case, name, value) => {
      const logEvent = vi.spyOn(telemetry, "logEvent").mockImplementation(() => {});
      sendWebVitalsMetric({ id: "v1", name, value }, config);
      expect(logEvent).not.toHaveBeenCalled();
    });

    it("sends no event when the session is sampled out", () => {
      const logEvent = vi.spyOn(telemetry, "logEvent").mockImplementation(() => {});
      sendWebVitalsMetric({ id: "v1", name: "LCP", value: 9000 }, { ...config, sampleRate: 0 });
      expect(logEvent).not.toHaveBeenCalled();
    });
  });

  describe("sendWebVitalsMetric Dispatch", () => {
    it("dispatches metric via navigator.sendBeacon when available", () => {
      const mockSendBeacon = vi.fn().mockReturnValue(true);
      (globalThis as any).navigator = { sendBeacon: mockSendBeacon };

      const metric: WebVitalsMetric = {
        id: "v1-12345",
        name: "LCP",
        value: 2100,
      };

      const result = sendWebVitalsMetric(metric, {
        endpoint: "/api/telemetry/vitals",
        sampleRate: 1.0,
      });

      expect(result).toBe(true);
      expect(mockSendBeacon).toHaveBeenCalled();
    });

    it("falls back to fetch when sendBeacon is not available", () => {
      delete (globalThis as any).navigator;
      const mockFetch = vi.fn().mockResolvedValue(new Response());
      globalThis.fetch = mockFetch;

      const metric: WebVitalsMetric = {
        id: "v1-67890",
        name: "CLS",
        value: 0.08,
      };

      const result = sendWebVitalsMetric(metric, {
        endpoint: "/api/telemetry/vitals",
        sampleRate: 1.0,
      });

      expect(result).toBe(true);
      expect(mockFetch).toHaveBeenCalled();
    });

    it("skips dispatch when disabled or sampled out", () => {
      const mockFetch = vi.fn();
      globalThis.fetch = mockFetch;

      const metric: WebVitalsMetric = {
        id: "v1-00000",
        name: "FCP",
        value: 1200,
      };

      const result = sendWebVitalsMetric(metric, {
        enabled: false,
      });

      expect(result).toBe(false);
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });
});
