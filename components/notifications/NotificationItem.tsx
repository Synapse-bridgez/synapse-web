"use client";

import { memo, useState } from "react";
import { AMBER, BORDER, DIM, MONO, STATUS_META } from "@/lib/constants";
import type { AppNotification } from "@/lib/notifications/NotificationStore";
import type { TxStatus } from "@/lib/types";

function timeAgo(timestamp: number): string {
  const difference = Math.floor((Date.now() - timestamp) / 1000);
  if (difference < 60) return `${difference}s ago`;
  if (difference < 3600) return `${Math.floor(difference / 60)}m ago`;
  return `${Math.floor(difference / 3600)}h ago`;
}

function statusColor(status?: string): string {
  if (!status) return AMBER;
  return STATUS_META[status.toUpperCase() as TxStatus]?.color ?? AMBER;
}

export const NotificationItem = memo(function NotificationItem({ notification, onDismiss }: { notification: AppNotification; onDismiss: (id: string) => void }) {
  const [focused, setFocused] = useState(false);
  const [dismissFocused, setDismissFocused] = useState(false);

  return (
    <div role="listitem" data-testid="notification-item" style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "10px 14px", borderBottom: `1px solid ${BORDER}`, background: notification.read ? "transparent" : "rgba(245,166,35,0.04)" }}>
      <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: "50%", background: statusColor(notification.toStatus), marginTop: 4, flexShrink: 0 }} />
      <div
        role="button"
        tabIndex={0}
        aria-label={notification.message}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            event.currentTarget.click();
          }
        }}
        style={{ flex: 1, minWidth: 0, cursor: "pointer", outline: focused ? `2px solid ${AMBER}` : "none", outlineOffset: 2, borderRadius: 2 }}
      >
        <div style={{ fontSize: 10, color: "#eee", fontFamily: MONO, wordBreak: "break-word", marginBottom: 3 }}>{notification.message}</div>
        <div style={{ fontSize: 8, color: DIM, fontFamily: MONO, letterSpacing: "0.08em" }}>{timeAgo(notification.timestamp)}</div>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(notification.id)}
        aria-label={`Dismiss notification: ${notification.message}`}
        onFocus={() => setDismissFocused(true)}
        onBlur={() => setDismissFocused(false)}
        style={{ background: "none", border: "none", color: DIM, cursor: "pointer", fontSize: 11, padding: 2, flexShrink: 0, transition: "color 0.15s", outline: dismissFocused ? `2px solid ${AMBER}` : "none", outlineOffset: 2, borderRadius: 2 }}
        onMouseEnter={(event) => (event.currentTarget.style.color = "#fff")}
        onMouseLeave={(event) => (event.currentTarget.style.color = DIM)}
      >✕</button>
    </div>
  );
});
