import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { Shell } from "./Shell";
import { ToastProvider } from "@/components/ui/Toast";
import { TAB_PANEL_ID, TABS } from "@/lib/tabs";

const notFoundMock = vi.fn();
vi.mock("next/navigation", () => ({
  notFound: () => notFoundMock(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/dashboard",
}));

// ── dependency mocks ────────────────────────────────────────────────────────

vi.mock("@/lib/wallet/WalletProvider", () => ({
  useWallet: () => ({
    address: null,
    accounts: [],
    connecting: false,
    error: null,
    connect: vi.fn(),
    disconnect: vi.fn(),
    switchAccount: vi.fn(),
  }),
  WalletProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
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

vi.mock("@/lib/flags/FlagProvider", () => ({
  useFlag: (_key: string) => true,
  useFlags: () => ({
    flags: {},
    isEnabled: () => true,
    status: "ready",
    source: "empty",
    stale: false,
    refresh: vi.fn(),
  }),
  FlagProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/lib/i18n/I18nProvider", () => ({
  useTranslations: (ns: string) => (key: string) => {
    // Return tab keys uppercased so the tests can query by /DASHBOARD/i etc.
    if (key.startsWith("tabs.")) return key.replace("tabs.", "").toUpperCase();
    return key;
  },
  useLocale: () => "en",
  I18nProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/lib/notifications/NotificationStore", () => ({
  NotificationProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("./notifications/NotificationCenter", () => ({
  NotificationCenter: () => null,
}));

vi.mock("@/components/wallet/SessionAuditPanel", () => ({
  SessionAuditPanel: () => null,
}));

vi.mock("@/components/wallet/OriginBadge", () => ({
  OriginBadge: () => null,
}));

vi.mock("@/components/ui/ContractSwitcher", () => ({
  ContractSwitcher: () => null,
}));

vi.mock("@/components/wallet/NoWalletGuidance", () => ({
  NoWalletGuidance: () => null,
}));

vi.mock("@/lib/dev-tools/ProfilerOverlay", () => ({
  Profiled: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  ProfilerOverlay: () => null,
}));

vi.mock("@/components/onboarding/GuidedTour", () => ({
  GuidedTour: () => null,
}));

vi.mock("./command-palette/CommandPalette", () => ({
  CommandPalette: () => null,
}));

vi.mock("@/components/ui/TabErrorBoundary", () => ({
  TabErrorBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// Stub out all lazy-loaded tab modules
vi.mock("./dashboard/DashboardTab", () => ({
  DashboardTab: () => <div>Dashboard</div>,
}));
vi.mock("./transactions/TransactionsTab", () => ({
  TransactionsTab: () => <div>Transactions</div>,
}));
vi.mock("./admin/AdminTab", () => ({
  AdminTab: () => <div>Admin</div>,
}));
vi.mock("./docs/DocsTab", () => ({
  DocsTab: () => <div>Docs</div>,
}));

// ── helpers ─────────────────────────────────────────────────────────────────

function renderShell(initialTab?: Parameters<typeof Shell>[0]["initialTab"]) {
  return render(
    <ToastProvider>
      <Shell initialTab={initialTab} />
    </ToastProvider>
  );
}

// ── tests ────────────────────────────────────────────────────────────────────

describe("Shell tab bar — ARIA and keyboard", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders a tablist container", () => {
    renderShell();
    expect(screen.getByRole("tablist")).toBeInTheDocument();
  });

  it("renders the default dashboard tab as selected", () => {
    renderShell();
    const tab = screen.getByRole("tab", { name: /DASHBOARD/i });
    expect(tab).toHaveAttribute("aria-selected", "true");
  });

  it("sets aria-selected=false on non-active tabs", () => {
    renderShell();
    const tab = screen.getByRole("tab", { name: /TRANSACTIONS/i });
    expect(tab).toHaveAttribute("aria-selected", "false");
  });

  it("honours the initialTab prop", () => {
    renderShell("transactions");
    const tab = screen.getByRole("tab", { name: /TRANSACTIONS/i });
    expect(tab).toHaveAttribute("aria-selected", "true");
  });

  it("links each tab to its panel via aria-controls / aria-labelledby", () => {
    renderShell();
    const tab = screen.getByRole("tab", { name: /DASHBOARD/i });
    expect(tab).toHaveAttribute("aria-controls", TAB_PANEL_ID);
    expect(tab).toHaveAttribute("id", "tab-dashboard");

    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveAttribute("aria-labelledby", "tab-dashboard");
    expect(panel).toHaveAttribute("id", TAB_PANEL_ID);
  });

  it("points every tab at the rendered panel and relabels it on keyboard navigation (#678)", () => {
    window.history.replaceState(null, "", "/dashboard");
    renderShell();
    const panel = screen.getByRole("tabpanel");
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(TABS.length);
    for (const tab of tabs) {
      expect(document.getElementById(tab.getAttribute("aria-controls")!)).toBe(panel);
    }

    fireEvent.keyDown(screen.getByRole("tab", { name: /DASHBOARD/i }), { key: "ArrowRight" });
    const active = screen.getByRole("tab", { selected: true });
    expect(active).toHaveAttribute("id", "tab-transactions");
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", active.id);
  });

  it("switches tab on click and updates aria-selected", () => {
    renderShell();
    const adminTab = screen.getByRole("tab", { name: /ADMIN/i });
    fireEvent.click(adminTab);
    expect(adminTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /DASHBOARD/i })).toHaveAttribute(
      "aria-selected",
      "false"
    );
  });

  it("moves to next tab on ArrowRight", () => {
    renderShell();
    const dashboardTab = screen.getByRole("tab", { name: /DASHBOARD/i });
    fireEvent.keyDown(dashboardTab, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: /TRANSACTIONS/i })).toHaveAttribute(
      "aria-selected",
      "true"
    );
  });

  it("moves to previous tab on ArrowLeft", () => {
    renderShell("transactions");
    const transactionsTab = screen.getByRole("tab", { name: /TRANSACTIONS/i });
    fireEvent.keyDown(transactionsTab, { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: /DASHBOARD/i })).toHaveAttribute(
      "aria-selected",
      "true"
    );
  });

  it("wraps from last tab back to first on ArrowRight", () => {
    renderShell("docs");
    const docsTab = screen.getByRole("tab", { name: /DOCS/i });
    fireEvent.keyDown(docsTab, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: /DASHBOARD/i })).toHaveAttribute(
      "aria-selected",
      "true"
    );
  });

  it("wraps from first tab to last on ArrowLeft", () => {
    renderShell("dashboard");
    const dashboardTab = screen.getByRole("tab", { name: /DASHBOARD/i });
    fireEvent.keyDown(dashboardTab, { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: /DOCS/i })).toHaveAttribute("aria-selected", "true");
  });

  it("inactive tabs have tabIndex -1 and active tab has tabIndex 0", () => {
    renderShell();
    expect(screen.getByRole("tab", { name: /DASHBOARD/i })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("tab", { name: /TRANSACTIONS/i })).toHaveAttribute("tabindex", "-1");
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
