import type { KeyboardEvent } from "react";
import type { Tab } from "@/components/Shell";
import { AMBER, DIM, MONO } from "@/lib/constants";
import { TAB_PANEL_ID } from "@/lib/tabs";

interface ShellTabButtonProps {
  /** DOM id, referenced by the tab panel's `aria-labelledby`. */
  id: string;
  /** The tab this button represents. */
  tab: Tab;
  /** Whether this tab is currently selected. */
  active: boolean;
  /** Whether the shell is in mobile layout. */
  mobile: boolean;
  /** Display label — defaults to the uppercased tab key if omitted. */
  label?: string;
  onSelect: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}

export function ShellTabButton({
  id,
  tab,
  active,
  mobile,
  label,
  onSelect,
  onKeyDown,
}: ShellTabButtonProps) {
  return (
    <button
      id={id}
      className="shell-tab"
      type="button"
      role="tab"
      aria-selected={active}
      aria-controls={TAB_PANEL_ID}
      tabIndex={active ? 0 : -1}
      data-tour={tab}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      style={{
        padding: mobile ? "12px 16px" : "12px 22px",
        background: "none",
        border: "none",
        cursor: "pointer",
        fontFamily: MONO,
        fontSize: 11,
        letterSpacing: "0.1em",
        color: active ? "var(--fg-strong)" : DIM,
        borderBottom: active ? `2px solid ${AMBER}` : "2px solid transparent",
        marginBottom: -1,
        transition: "color 0.15s",
        flex: mobile ? "1 0 auto" : undefined,
        whiteSpace: "nowrap",
        outlineOffset: "-2px",
      }}
      onMouseEnter={(event) => {
        if (!active) event.currentTarget.style.color = "var(--fg-hover, " + AMBER + ")";
      }}
      onMouseLeave={(event) => {
        if (!active) event.currentTarget.style.color = DIM;
      }}
    >
      {label ?? tab.toUpperCase()}
    </button>
  );
}
