"use client";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import { NotificationCenter } from "./notifications/NotificationCenter";
import { NotificationProvider } from "@/lib/notifications/NotificationStore";
import { TabErrorBoundary } from "@/components/ui/TabErrorBoundary";
import { GuidedTour } from "@/components/onboarding/GuidedTour";
import { CommandPalette, type Command } from "./command-palette/CommandPalette";
import { SessionAuditPanel } from "@/components/wallet/SessionAuditPanel";
import { ContractSwitcher } from "@/components/ui/ContractSwitcher";
import {
  ACCENT_SOFT,
  ACCENT_WEAK,
  AMBER,
  AMBER_GLOW,
  BG1,
  BORDER,
  DIM,
  DOCS_SITE_URL,
  FG_MUTED,
  HOVER,
  MONO,
  NEUTRAL,
  STATUS_META,
} from "@/lib/constants";
import { useSorobanStatus } from "@/lib/soroban/useSorobanStatus";
import { useWallet } from "@/lib/wallet/WalletProvider";
import { useToast } from "@/components/ui/Toast";
import { OriginBadge } from "@/components/wallet/OriginBadge";
import { shortId } from "@/lib/utils";
import { useLocale, useTranslations } from "@/lib/i18n/I18nProvider";
import { LOCALES, LOCALE_COOKIE, LOCALE_LABELS, type Locale } from "@/i18n/config";
import { useWalletExtensionDetection } from "@/lib/wallet/detection";
import { NoWalletGuidance } from "@/components/wallet/NoWalletGuidance";
import { Profiled, ProfilerOverlay } from "@/lib/dev-tools/ProfilerOverlay";
import { resolveActiveTab, visibleTabs, type FlagKey } from "@/lib/flags/definitions";
import { useFlag, useFlags } from "@/lib/flags/FlagProvider";
import { DEFAULT_TAB, TABS, tabFromPathname, tabPath, type Tab } from "@/lib/tabs";
import { ShellTabButton } from "@/components/shell/ShellTabButton";

export type { Tab };

// Lazy-load the QR connect modal so its QR rendering code is not pulled into
// the initial wallet shell bundle; it is only needed after the user clicks connect.
const QrConnectModal = dynamic(() => import("./wallet/QrConnectModal"), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.8)",
        zIndex: 300,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: MONO,
        fontSize: 11,
        color: DIM,
        letterSpacing: "0.1em",
      }}
    >
      LOADING QR CONNECT…
    </div>
  ),
});

/** Viewport width (px) below which the header and tab bar switch to the mobile layout. */
const MOBILE_MAX = 768;

const TabLoadingFallback = () => (
  <div
    role="status"
    aria-live="polite"
    style={{
      padding: "40px 20px",
      textAlign: "center",
      fontFamily: MONO,
      fontSize: 11,
      color: DIM,
      letterSpacing: "0.1em",
    }}
  >
    LOADING TAB MODULE…
  </div>
);

// Code-split each tab into lazy-loaded chunks via next/dynamic
const DashboardTab = dynamic(
  () => import("./dashboard/DashboardTab").then((mod) => mod.DashboardTab),
  { loading: () => <TabLoadingFallback /> }
);

const TransactionsTab = dynamic(
  () => import("./transactions/TransactionsTab").then((mod) => mod.TransactionsTab),
  { loading: () => <TabLoadingFallback /> }
);

const AdminTab = dynamic(() => import("./admin/AdminTab").then((mod) => mod.AdminTab), {
  loading: () => <TabLoadingFallback />,
});

const DocsTab = dynamic(() => import("./docs/DocsTab").then((mod) => mod.DocsTab), {
  loading: () => <TabLoadingFallback />,
});

type Theme = "dark" | "light";
const THEME_STORAGE_KEY = "synapse-theme";

function getPreferredTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === "dark" || stored === "light") return stored;
  if (typeof window.matchMedia !== "function") return "dark";
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function Shell({ initialTab = DEFAULT_TAB }: { initialTab?: Tab }) {
  const [selectedTab, setSelectedTab] = useState<Tab>(
    () => tabFromPathname(typeof window !== "undefined" ? window.location.pathname : null) ?? initialTab
  );
  const [theme, setTheme] = useState<Theme>("dark");
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [showGuidance, setShowGuidance] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [tourSignal, setTourSignal] = useState(0);

  const { status: rpcStatus, lastEventAge, health: rpcHealth } = useSorobanStatus();
  const { address, accounts, connecting, error, connect, disconnect, switchAccount } = useWallet();
  const { hasAny, checked } = useWalletExtensionDetection();

  const {
    status: flagStatus,
    source: flagSource,
    stale: flagStale,
    lastError: flagError,
  } = useFlags();
  const adminEnabled = useFlag("tab.admin");
  const docsEnabled = useFlag("tab.docs");
  const isFlagEnabled = useCallback(
    (key: FlagKey) =>
      key === "tab.admin" ? adminEnabled : key === "tab.docs" ? docsEnabled : true,
    [adminEnabled, docsEnabled]
  );

  // A tab can be switched off remotely while it is open; re-validate on every render.
  const shownTabs = visibleTabs(TABS, isFlagEnabled);
  const resolvedTab = resolveActiveTab(TABS, selectedTab, isFlagEnabled);
  const tab: Tab = isTab(resolvedTab) ? resolvedTab : DEFAULT_TAB;
  const tab: Tab = resolveActiveTab(TABS, selectedTab, isFlagEnabled) ?? DEFAULT_TAB;

  const connected = address !== null;
  const canSwitch = connected && accounts.length > 1;
  const { toast } = useToast();
  const t = useTranslations("Shell");
  const locale = useLocale();
  const navRef = useRef<HTMLElement>(null);

  // Selecting a tab updates the URL in-place so each tab is linkable.
  const handleTabSelect = useCallback((next: Tab) => {
    setSelectedTab(next);
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", tabPath(next));
    }
  }, []);

  useEffect(() => {
    const onPopState = () => setSelectedTab(tabFromPathname(window.location.pathname));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    setTheme(getPreferredTheme());
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    if (error) toast(error.message, "error");
  }, [error, toast]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(`(max-width: ${MOBILE_MAX - 1}px)`);
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const prevAddress = useRef<string | null>(null);
  useEffect(() => {
    if (address && !prevAddress.current) {
      toast(t("walletConnected", { address: shortId(address) }), "success");
    } else if (address && prevAddress.current && address !== prevAddress.current) {
      toast(`Active account: ${shortId(address)}`, "success");
    }
    prevAddress.current = address;
  }, [address, toast, t]);

  const onLocaleChange = (next: Locale) => {
    document.cookie = `${LOCALE_COOKIE}=${next};path=/;max-age=31536000;samesite=lax`;
    window.location.reload();
  };

  // WCAG 2.1 §3.2.1 — Arrow-key navigation within the tablist.
  const handleTabKeyDown = useCallback(
    (e: React.KeyboardEvent, index: number) => {
      const count = shownTabs.length;
      let nextIndex = index;
      if (e.key === "ArrowRight") {
        nextIndex = (index + 1) % count;
      } else if (e.key === "ArrowLeft") {
        nextIndex = (index - 1 + count) % count;
      } else if (e.key === "Home") {
        nextIndex = 0;
      } else if (e.key === "End") {
        nextIndex = count - 1;
      } else {
        return;
      }
      e.preventDefault();
      const target = shownTabs[nextIndex];
      if (!target) return;
      handleTabSelect(target);
      const buttons = navRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      buttons?.[nextIndex]?.focus();
    },
    [shownTabs, handleTabSelect]
  );

  const handleConnectClick = () => {
    if (connected) {
      disconnect();
    } else if (checked && !hasAny) {
      setShowGuidance(true);
    } else {
      connect();
    }
  };

  const commands = useMemo<Command[]>(
    () => [
      ...shownTabs.map((target) => ({
        id: `go-${target}`,
        label: `Go to ${t(`tabs.${target}`)}`,
        keywords: ["navigate", "tab", target],
        action: () => handleTabSelect(target),
      })),
      {
        id: "toggle-theme",
        label: theme === "dark" ? "Switch to light theme" : "Switch to dark theme",
        keywords: ["theme", "dark", "light", "appearance"],
        action: () => setTheme((current) => (current === "dark" ? "light" : "dark")),
      },
      {
        id: "wallet",
        label: connected ? "Disconnect wallet" : "Connect wallet",
        keywords: ["wallet", "connect", "disconnect", "account"],
        action: handleConnectClick,
      },
      {
        id: "security-briefing",
        label: "Show wallet security briefing",
        keywords: ["security", "help", "tour", "phishing"],
        action: () => setTourSignal((s) => s + 1),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shownTabs.join(","), t, theme, connected, handleTabSelect]
  );

  return (
    <NotificationProvider>
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          overflowX: "hidden",
        }}
      >
        {/* ── Header ── */}
        <header
          className="shell-header"
          role="banner"
          style={{
            flexDirection: isMobile ? "column" : "row",
            alignItems: isMobile ? "stretch" : "center",
            gap: isMobile ? 10 : 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{ fontSize: 14, fontWeight: 700, letterSpacing: "0.14em", color: NEUTRAL }}
            >
              SYNAPSE
            </span>
            <span
              aria-hidden="true"
              style={{
                width: 9,
                height: 9,
                borderRadius: "50%",
                background: AMBER,
                display: "inline-block",
                boxShadow: `0 0 8px 2px ${AMBER_GLOW}`,
              }}
            />
            <span
              style={{ fontSize: 14, fontWeight: 700, letterSpacing: "0.14em", color: NEUTRAL }}
            >
              CORE
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              justifyContent: isMobile ? "space-between" : "flex-end",
            }}
          >
            <OriginBadge />
            <ContractSwitcher />
            <button
              type="button"
              onClick={() => setTourSignal((s) => s + 1)}
              aria-label="Show wallet security briefing"
              title="Wallet security briefing"
              style={{
                background: "none",
                border: `1px solid ${BORDER}`,
                color: DIM,
                fontFamily: MONO,
                fontSize: 11,
                width: 26,
                height: 26,
                lineHeight: 1,
                cursor: "pointer",
              }}
            >
              ?
            </button>
            <span
              style={{
                fontSize: 9,
                color: DIM,
                letterSpacing: "0.14em",
                padding: "3px 10px",
                border: `1px solid ${BORDER}`,
              }}
            >
              {t("network")}
            </span>
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span
                style={{
                  position: "absolute",
                  width: 1,
                  height: 1,
                  overflow: "hidden",
                  clip: "rect(0 0 0 0)",
                }}
              >
                {t("language")}
              </span>
              <select
                aria-label={t("language")}
                value={locale}
                onChange={(e) => onLocaleChange(e.target.value as Locale)}
                style={{
                  background: "transparent",
                  border: `1px solid ${BORDER}`,
                  color: DIM,
                  fontFamily: MONO,
                  fontSize: 10,
                  letterSpacing: "0.08em",
                  padding: "4px 6px",
                  cursor: "pointer",
                }}
              >
                {LOCALES.map((l) => (
                  <option key={l} value={l} style={{ background: BG1, color: NEUTRAL }}>
                    {LOCALE_LABELS[l]}
                  </option>
                ))}
              </select>
            </label>
            <span
              aria-hidden="true"
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: connected ? STATUS_META.COMPLETED.color : FG_MUTED,
                display: "inline-block",
                boxShadow: connected ? `0 0 6px 2px ${STATUS_META.COMPLETED.glow}` : "none",
                transition: "all 0.3s",
              }}
            />
            {connected && <SessionAuditPanel />}
            <NotificationCenter />
            <div style={{ position: "relative" }}>
              <button
                data-tour="wallet"
                onClick={handleConnectClick}
                disabled={connecting}
                aria-haspopup={canSwitch ? "listbox" : undefined}
                aria-expanded={canSwitch ? switcherOpen : undefined}
                style={{
                  padding: "7px 18px",
                  background: connected ? "transparent" : ACCENT_WEAK,
                  border: `1px solid ${connected ? BORDER : AMBER}`,
                  color: connected ? FG_MUTED : AMBER,
                  fontFamily: MONO,
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: connecting ? "wait" : "pointer",
                  letterSpacing: "0.06em",
                  transition: "all 0.2s",
                  opacity: connecting ? 0.6 : 1,
                }}
                onMouseEnter={(e) => {
                  if (!connected) e.currentTarget.style.background = ACCENT_SOFT;
                }}
                onMouseLeave={(e) => {
                  if (!connected) e.currentTarget.style.background = ACCENT_WEAK;
                }}
              >
                {connecting ? t("connecting") : connected ? shortId(address) : t("connectWallet")}
                {canSwitch ? " ▾" : ""}
              </button>

              {canSwitch && switcherOpen && (
                <div
                  role="listbox"
                  aria-label="Switch active account"
                  style={{
                    position: "absolute",
                    top: "calc(100% + 6px)",
                    right: 0,
                    minWidth: 220,
                    background: BG1,
                    border: `1px solid ${BORDER}`,
                    zIndex: 20,
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  {accounts.map((acct) => {
                    const active = acct === address;
                    return (
                      <button
                        key={acct}
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          if (!active) switchAccount(acct);
                          setSwitcherOpen(false);
                        }}
                        style={{
                          padding: "9px 14px",
                          background: active ? ACCENT_WEAK : "transparent",
                          border: "none",
                          borderBottom: `1px solid ${BORDER}`,
                          color: active ? AMBER : FG_MUTED,
                          fontFamily: MONO,
                          fontSize: 11,
                          textAlign: "left",
                          cursor: "pointer",
                          letterSpacing: "0.04em",
                        }}
                        onMouseEnter={(e) => {
                          if (!active) e.currentTarget.style.background = HOVER;
                        }}
                        onMouseLeave={(e) => {
                          if (!active) e.currentTarget.style.background = "transparent";
                        }}
                      >
                        {active ? "● " : "○ "}
                        {shortId(acct)}
                      </button>
                    );
                  })}
                  <button
                    onClick={() => {
                      setSwitcherOpen(false);
                      disconnect();
                    }}
                    style={{
                      padding: "9px 14px",
                      background: "transparent",
                      border: "none",
                      color: DIM,
                      fontFamily: MONO,
                      fontSize: 11,
                      textAlign: "left",
                      cursor: "pointer",
                      letterSpacing: "0.04em",
                    }}
                  >
                    disconnect
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* ── No Wallet Guidance Modal ── */}
        {showGuidance && (
          <div
            role="presentation"
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(0,0,0,0.8)",
              zIndex: 300,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
            onClick={() => setShowGuidance(false)}
          >
            <div onClick={(e) => e.stopPropagation()}>
              <NoWalletGuidance
                onClose={() => setShowGuidance(false)}
                onProceedAnyway={() => {
                  setShowGuidance(false);
                  connect();
                }}
              />
            </div>
          </div>
        )}

        {/* ── Tab Bar ── */}
        <nav
          ref={navRef}
          className="shell-nav"
          role="tablist"
          aria-label={t("sections")}
          data-tour="nav"
          style={{
            overflowX: isMobile ? "auto" : undefined,
            WebkitOverflowScrolling: "touch",
          }}
        >
          {shownTabs.map((tabKey, index) => (
            <ShellTabButton
              key={tabKey}
              tab={tabKey}
              active={tab === tabKey}
              mobile={isMobile}
              onSelect={() => handleTabSelect(tabKey)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
            />
          ))}
        </nav>

        {/* ── Body ── */}
        <main
          className="shell-main"
          id={`tabpanel-${tab}`}
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          tabIndex={-1}
          style={{ overflowX: "hidden" }}
        >
          {tab === "dashboard" && (
            <TabErrorBoundary title={t("tabError", { tab: t("tabs.dashboard") })}>
              <Profiled id="DashboardTab">
                <DashboardTab />
              </Profiled>
            </TabErrorBoundary>
          )}
          {tab === "transactions" && (
            <TabErrorBoundary title={t("tabError", { tab: t("tabs.transactions") })}>
              <Profiled id="TransactionsTab">
                <TransactionsTab />
              </Profiled>
            </TabErrorBoundary>
          )}
          {tab === "admin" && (
            <TabErrorBoundary title={t("tabError", { tab: t("tabs.admin") })}>
              <Profiled id="AdminTab">
                <AdminTab />
              </Profiled>
            </TabErrorBoundary>
          )}
          {tab === "docs" && (
            <TabErrorBoundary title={t("tabError", { tab: t("tabs.docs") })}>
              <Profiled id="DocsTab">
                <DocsTab />
              </Profiled>
            </TabErrorBoundary>
          )}
        </main>

        {/* ── Footer ── */}
        <footer
          role="contentinfo"
          style={{
            borderTop: `1px solid ${BORDER}`,
            padding: isMobile ? "10px 16px" : "10px 28px",
            display: "flex",
            flexDirection: isMobile ? "column" : "row",
            gap: isMobile ? 6 : 0,
            justifyContent: "space-between",
            background: BG1,
          }}
        >
          <span style={{ fontSize: 9, color: DIM, letterSpacing: "0.1em" }}>
            {t("footer", { version: "0.1.0" })}
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <a
              href={DOCS_SITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontSize: 9,
                letterSpacing: "0.1em",
                color: DIM,
                textDecoration: "none",
              }}
            >
              DOCS ↗
            </a>
            <span style={{ fontSize: 9, letterSpacing: "0.1em" }}>
              {flagStatus === "loading"
                ? "FLAGS: loading"
                : flagSource === "remote"
                  ? ""
                  : `FLAGS: ${flagSource === "cache" ? "cached" : "defaults"}${flagStale ? " (stale)" : ""}${
                      flagError ? ` · ${flagError}` : ""
                    }`}
            </span>
            <span
              style={{
                fontSize: 9,
                letterSpacing: "0.1em",
                color:
                  rpcStatus === "connected"
                    ? STATUS_META.COMPLETED.color
                    : rpcStatus === "error"
                      ? STATUS_META.FAILED.color
                      : DIM,
              }}
            >
              ⬡ {t("rpc.label")}:{" "}
              {rpcStatus === "connected"
                ? lastEventAge
                  ? t("rpc.connectedWithEvent", { age: lastEventAge })
                  : t("rpc.connected")
                : rpcStatus === "error"
                  ? rpcHealth.error
                    ? t("rpc.errorWithDetail", { detail: rpcHealth.error })
                    : t("rpc.error")
                  : t("rpc.connecting")}
            </span>
          </span>
        </footer>

        <GuidedTour reopenSignal={tourSignal} />
        <CommandPalette
          open={paletteOpen}
          onOpen={() => setPaletteOpen(true)}
          onClose={() => setPaletteOpen(false)}
          commands={commands}
        />
        <ProfilerOverlay />
      </div>
    </NotificationProvider>
  );
}
