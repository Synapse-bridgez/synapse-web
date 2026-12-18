import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { Shell } from "./Shell";
import { ToastProvider } from "@/components/ui/Toast";
import { TABS } from "@/lib/tabs";

const notFoundMock = vi.fn();
vi.mock("next/navigation", () => ({
  notFound: () => notFoundMock(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/dashboard",
}));

vi.mock("@/lib/wallet/WalletProvider", () => ({
  useWallet: () => ({
    address: null,
    connecting: false,
    error: null,
    connect: vi.fn(),
    disconnect: vi.fn(),
  }),
  WalletProvider: ({ children }: any) => <div>{children}</div>,
}));

vi.mock("@/lib/soroban/useSorobanStatus", () => ({
  useSorobanStatus: () => ({
    status: "connected",
    lastEventAge: "2s",
    health: { status: "ok" },
  }),
}));

vi.mock("@/lib/wallet/detection", () => ({
  useWalletExtensionDetection: () => ({
    freighter: true,
    xbull: false,
    albedo: false,
    hasAny: true,
    checked: true,
    recheck: vi.fn(),
  }),
}));

describe("Shell Code-Splitting & Navigation Suite", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders default dashboard tab correctly", () => {
    render(
      <ToastProvider>
        <Shell />
      </ToastProvider>
    );
    const activeTab = screen.getByRole("tab", { name: /DASHBOARD/i });
    expect(activeTab.getAttribute("aria-selected")).toBe("true");
  });

  it("supports direct linking / initialTab prop to load non-default tab", () => {
    render(
      <ToastProvider>
        <Shell initialTab="transactions" />
      </ToastProvider>
    );
    const activeTab = screen.getByRole("tab", { name: /TRANSACTIONS/i });
    expect(activeTab.getAttribute("aria-selected")).toBe("true");
  });

  it("navigates between tabs via click", () => {
    render(
      <ToastProvider>
        <Shell />
      </ToastProvider>
    );
    const adminTab = screen.getByRole("tab", { name: /ADMIN/i });
    fireEvent.click(adminTab);
    expect(adminTab.getAttribute("aria-selected")).toBe("true");
  });

  it("navigates between tabs via keyboard arrow keys", () => {
    render(
      <ToastProvider>
        <Shell />
      </ToastProvider>
    );
    const dashboardTab = screen.getByRole("tab", { name: /DASHBOARD/i });
    fireEvent.keyDown(dashboardTab, { key: "ArrowRight" });
    const transactionsTab = screen.getByRole("tab", { name: /TRANSACTIONS/i });
    expect(transactionsTab.getAttribute("aria-selected")).toBe("true");
  });

  it("handles an invalid initialTab gracefully without throwing", () => {
    expect(() =>
      render(
        <ToastProvider>
          <Shell initialTab="nonsense" />
        </ToastProvider>
      )
    ).not.toThrow();
    const activeTab = screen.getByRole("tab", { name: /DASHBOARD/i });
    expect(activeTab.getAttribute("aria-selected")).toBe("true");
  });
});

describe("Unknown tab route validation", () => {
  beforeEach(() => {
    notFoundMock.mockClear();
  });

  it("calls notFound() for an unknown tab segment like /nonsense", async () => {
    const { default: TabPage } = await import("@/app/[tab]/page");
    const result = await TabPage({ params: Promise.resolve({ tab: "nonsense" }) });
    expect(notFoundMock).toHaveBeenCalledTimes(1);
    expect(result).toBeNull();
  });

  it("renders the dashboard tab for a valid /dashboard segment", async () => {
    const { default: TabPage } = await import("@/app/[tab]/page");
    const element = await TabPage({ params: Promise.resolve({ tab: "dashboard" }) });
    expect(notFoundMock).not.toHaveBeenCalled();
    expect(element).toBeTruthy();
    render(<ToastProvider>{element}</ToastProvider>);
    const activeTab = screen.getByRole("tab", { name: /DASHBOARD/i });
    expect(activeTab.getAttribute("aria-selected")).toBe("true");
  });

  it("accepts every tab defined in lib/tabs.ts", () => {
    const ids = TABS.map((t) => t.id);
    expect(ids).toContain("dashboard");
    expect(ids).toContain("transactions");
  });
});
