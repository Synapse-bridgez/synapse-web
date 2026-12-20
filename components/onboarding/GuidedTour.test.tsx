import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GuidedTour } from "./GuidedTour";
import * as announceModule from "@/lib/a11y/announce";

// Always start with a fresh "unseen" state so the tour shows.
beforeEach(() => {
  vi.spyOn(window.localStorage.__proto__, "getItem").mockReturnValue(null);
  vi.spyOn(window.localStorage.__proto__, "setItem").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

function renderTour(props: { reopenSignal?: number } = {}) {
  return render(<GuidedTour {...props} />);
}

describe("GuidedTour — keyboard and screen-reader accessibility", () => {
  it("renders a dialog with aria-modal", () => {
    renderTour();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
  });

  it("dialog is labelled by the step heading", () => {
    renderTour();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-labelledby", "guided-tour-title");
    expect(screen.getByRole("heading", { level: 2 })).toBeInTheDocument();
  });

  it("renders Next and Skip controls as buttons", () => {
    renderTour();
    expect(screen.getByRole("button", { name: /next/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /skip/i })).toBeInTheDocument();
  });

  it("Back button is absent on the first step", () => {
    renderTour();
    expect(screen.queryByRole("button", { name: /back/i })).not.toBeInTheDocument();
  });

  it("Back button appears after advancing to step 2", () => {
    renderTour();
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(screen.getByRole("button", { name: /back/i })).toBeInTheDocument();
  });

  it("Next advances the step", () => {
    renderTour();
    expect(screen.getByText(/step 1 of/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(screen.getByText(/step 2 of/i)).toBeInTheDocument();
  });

  it("Back goes to the previous step", () => {
    renderTour();
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    fireEvent.click(screen.getByRole("button", { name: /back/i }));
    expect(screen.getByText(/step 1 of/i)).toBeInTheDocument();
  });

  it("Skip closes the tour", () => {
    renderTour();
    fireEvent.click(screen.getByRole("button", { name: /skip/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Finish on the last step closes the tour", () => {
    renderTour();
    // Advance to the last step
    const nextBtn = () => screen.getByRole("button", { name: /next|finish/i });
    fireEvent.click(nextBtn());
    fireEvent.click(nextBtn());
    expect(screen.getByRole("button", { name: /finish/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /finish/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Escape key closes the tour", () => {
    renderTour();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("announces step title and position on mount via announce()", () => {
    const spy = vi.spyOn(announceModule, "announce");
    renderTour();
    expect(spy).toHaveBeenCalledWith(
      expect.stringMatching(/step 1 of \d+/i),
      "assertive"
    );
  });

  it("announces the new step title when advancing", () => {
    const spy = vi.spyOn(announceModule, "announce");
    renderTour();
    spy.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(spy).toHaveBeenCalledWith(
      expect.stringMatching(/step 2 of \d+/i),
      "assertive"
    );
  });

  it("contains a live region for assertive announcements", () => {
    renderTour();
    const live = screen.getByRole("status");
    expect(live).toHaveAttribute("aria-live", "assertive");
    expect(live).toHaveAttribute("aria-atomic", "true");
  });

  it("all buttons are keyboard-activatable (have type=button)", () => {
    renderTour();
    const buttons = screen.getAllByRole("button");
    for (const btn of buttons) {
      expect(btn).toHaveAttribute("type", "button");
    }
  });

  it("reopenSignal re-opens the tour and resets to step 1", () => {
    const { rerender } = renderTour({ reopenSignal: 0 });
    // Skip it
    fireEvent.click(screen.getByRole("button", { name: /skip/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Reopen
    rerender(<GuidedTour reopenSignal={1} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(/step 1 of/i)).toBeInTheDocument();
  });
});
