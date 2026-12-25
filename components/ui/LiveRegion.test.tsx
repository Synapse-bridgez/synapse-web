import React from "react";
import { render, screen, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { LiveRegion } from "./LiveRegion";
import { ANNOUNCEMENT_CLEAR_MS, ANNOUNCEMENT_GAP_MS, announce } from "@/lib/a11y/announce";

describe("LiveRegion Component & Announcement System", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("announces assertive messages immediately in the alert region", () => {
    render(<LiveRegion />);

    act(() => {
      announce("Critical error occurred", "assertive");
    });

    const assertiveRegion = screen.getByTestId("live-region-assertive");
    expect(assertiveRegion.textContent).toBe("Critical error occurred");
  });

  it("batches polite announcements after debounce window", () => {
    render(<LiveRegion />);

    act(() => {
      announce("Transaction tx-1 status: PROCESSING", "polite");
      announce("Transaction tx-2 status: COMPLETED", "polite");
    });

    const politeRegion = screen.getByTestId("live-region-polite");
    expect(politeRegion.textContent).toBe("");

    act(() => {
      vi.advanceTimersByTime(300);
    });

    expect(politeRegion.textContent).toContain("2 updates");
    expect(politeRegion.textContent).toContain("tx-1");
    expect(politeRegion.textContent).toContain("tx-2");
  });

  it("shows every announcement made in the same tick, emptying the region between them (#675)", () => {
    render(<LiveRegion />);
    const region = screen.getByTestId("live-region-assertive");
    const seen: string[] = [];
    const record = () => {
      const text = region.textContent ?? "";
      if (seen.at(-1) !== text) seen.push(text);
    };

    act(() => {
      announce("First", "assertive");
      announce("Second", "assertive");
      announce("Third", "assertive");
    });
    record();
    for (let elapsed = 0; elapsed < 1000; elapsed += 10) {
      act(() => {
        vi.advanceTimersByTime(10);
      });
      record();
    }

    expect(seen).toEqual(["First", "", "Second", "", "Third"]);
  });

  it("re-announces a repeated message by emptying the region first", () => {
    render(<LiveRegion />);
    const region = screen.getByTestId("live-region-assertive");

    act(() => announce("Failed", "assertive"));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    act(() => announce("Failed", "assertive"));
    expect(region.textContent).toBe("");
    act(() => {
      vi.advanceTimersByTime(ANNOUNCEMENT_GAP_MS);
    });
    expect(region.textContent).toBe("Failed");
  });

  it("clears the last message after the timeout but keeps both regions mounted", () => {
    render(<LiveRegion />);
    const region = screen.getByTestId("live-region-assertive");

    act(() => announce("Stale soon", "assertive"));
    act(() => {
      vi.advanceTimersByTime(ANNOUNCEMENT_CLEAR_MS - 1);
    });
    expect(region.textContent).toBe("Stale soon");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(region.textContent).toBe("");
    expect(screen.getByTestId("live-region-assertive")).toBe(region);
    expect(screen.getByTestId("live-region-polite")).toBeInTheDocument();
  });

  it("cancels pending writes on unmount", () => {
    const { unmount } = render(<LiveRegion />);
    act(() => {
      announce("One", "assertive");
      announce("Two", "assertive");
    });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
