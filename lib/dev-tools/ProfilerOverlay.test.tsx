import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import { DevProfiler, ProfilerOverlay } from "./ProfilerOverlay";

const PANEL_HINT = "Alt+P to collapse · Ctrl+Shift+P to hide";

function pressShortcut() {
  fireEvent.keyDown(window, { key: "P", ctrlKey: true, shiftKey: true });
}

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("DevProfiler", () => {
  it("renders its children in development", () => {
    render(
      <DevProfiler id="dev-child">
        <span>hello</span>
      </DevProfiler>
    );
    expect(screen.getByText("hello")).toBeTruthy();
  });

  it("renders children directly in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    render(
      <DevProfiler id="prod-child">
        <span>prod</span>
      </DevProfiler>
    );
    expect(screen.getByText("prod")).toBeTruthy();
  });

  it("renders nothing extra when given no children", () => {
    const { container } = render(<DevProfiler id="empty">{null}</DevProfiler>);
    expect(container.innerHTML).toBe("");
  });
});

describe("ProfilerOverlay", () => {
  it("renders nothing in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const { container } = render(<ProfilerOverlay />);
    expect(container.innerHTML).toBe("");
  });

  it("ignores the shortcut and the flag in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_PROFILER_OVERLAY", "true");
    const { container } = render(<ProfilerOverlay />);
    pressShortcut();
    expect(container.innerHTML).toBe("");
  });

  it("is hidden by default and toggles with Ctrl+Shift+P", () => {
    const { container } = render(<ProfilerOverlay />);
    expect(container.innerHTML).toBe("");
    pressShortcut();
    expect(screen.getByText(PANEL_HINT)).toBeTruthy();
    pressShortcut();
    expect(container.innerHTML).toBe("");
  });

  it("can be hidden with the shortcut when the flag starts it visible", () => {
    vi.stubEnv("NEXT_PUBLIC_PROFILER_OVERLAY", "true");
    const { container } = render(<ProfilerOverlay />);
    expect(screen.getByRole("button", { name: "Profiler" })).toBeTruthy();
    pressShortcut();
    expect(container.innerHTML).toBe("");
  });

  it("ignores partial, extended and auto-repeated key combinations", () => {
    const { container } = render(<ProfilerOverlay />);
    fireEvent.keyDown(window, { key: "p", ctrlKey: true });
    fireEvent.keyDown(window, { key: "P", shiftKey: true });
    fireEvent.keyDown(window, { key: "P", ctrlKey: true, shiftKey: true, altKey: true });
    fireEvent.keyDown(window, { key: "P", ctrlKey: true, shiftKey: true, repeat: true });
    expect(container.innerHTML).toBe("");
  });

  it("stops listening after unmount", () => {
    const remove = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(<ProfilerOverlay />);
    unmount();
    expect(remove).toHaveBeenCalledWith("keydown", expect.any(Function));
    remove.mockRestore();
  });

  it("toggles the panel via the button", () => {
    vi.stubEnv("NEXT_PUBLIC_PROFILER_OVERLAY", "true");
    render(<ProfilerOverlay />);
    expect(screen.queryByText(PANEL_HINT)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Profiler" }));
    expect(screen.getByText(PANEL_HINT)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hide profiler" }));
    expect(screen.queryByText(PANEL_HINT)).toBeNull();
  });

  it("toggles via Alt+P and ignores other keys", () => {
    vi.stubEnv("NEXT_PUBLIC_PROFILER_OVERLAY", "true");
    render(<ProfilerOverlay />);
    fireEvent.keyDown(window, { key: "p" });
    expect(screen.queryByText(PANEL_HINT)).toBeNull();
    fireEvent.keyDown(window, { key: "P", altKey: true });
    expect(screen.getByText(PANEL_HINT)).toBeTruthy();
  });

  it("shows recorded renders from DevProfiler", () => {
    vi.stubEnv("NEXT_PUBLIC_PROFILER_OVERLAY", "true");
    render(
      <>
        <DevProfiler id="overlay-tracked">
          <span>x</span>
        </DevProfiler>
        <ProfilerOverlay />
      </>
    );
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Profiler" }));
    });
    expect(screen.getByText("overlay-tracked")).toBeTruthy();
    expect(screen.queryByText("No renders recorded yet.")).toBeNull();
  });
});
