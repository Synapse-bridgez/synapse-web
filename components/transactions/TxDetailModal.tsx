import React, { useEffect, useId, useRef } from "react";
import type { Transaction } from "@/lib/types";
import { useFocusTrap } from "@/components/ui/useFocusTrap";
import { isTerminalStatus, type TransactionStatus } from "@/lib/soroban/types";

/**
 * Safe URL rendering helper.
 *
 * Chain-supplied and user-entered URLs are attacker-influenceable input.
 * Rendering them directly into an `href` allows `javascript:`, `data:`,
 * `vbscript:` and similar scheme injection. This helper only treats a URL
 * as clickable when it parses to an absolute http(s) URL; everything else
 * is rendered as inert text.
 */
export function getSafeHttpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Renders a chain-supplied URL as a clickable link only when it is a safe
 * http(s) URL. Unsafe schemes (javascript:, data:, vbscript:, ...) and
 * malformed values are rendered as plain, non-clickable text.
 */
export function SafeExternalLink({
  url,
  className,
  children,
}: {
  url: unknown;
  className?: string;
  children?: React.ReactNode;
}) {
  const safeUrl = getSafeHttpUrl(url);
  const label = children ?? (typeof url === "string" ? url : "");

  if (!safeUrl) {
    return <span className={className}>{label}</span>;
  }

  return (
    <a href={safeUrl} className={className} target="_blank" rel="noopener noreferrer nofollow">
      {label}
    </a>
  );
}

export interface TxDetailView {
  hash?: string;
  from?: string;
  to?: string;
  value?: string;
  status?: TransactionStatus;
  callbackUrl?: string;
  label?: string;
  toLabel?: string;
  memo?: string;
}

export interface TxDetailModalProps {
  /** Defaults to true so callers can mount the modal conditionally. */
  open?: boolean;
  onClose: () => void;
  tx?: TxDetailView | Transaction | null;
}

/** Normalizes a ledger Transaction (or an already-flat view) into display fields. */
function toView(tx: TxDetailModalProps["tx"]): TxDetailView | null {
  if (!tx) return null;
  if ("id" in tx) {
    return {
      hash: tx.id,
      from: tx.from,
      to: tx.to,
      value: `${tx.amount} ${tx.asset}`,
      status: tx.status,
      callbackUrl: tx.callback_url,
      memo: tx.memo,
    };
  }
  return tx;
}

function Field({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div className="tx-detail-field">
      <span className="tx-detail-field-label">{label}</span>
      <span className="tx-detail-field-value">{value ?? "—"}</span>
    </div>
  );
}

export function TxDetailModal({ open = true, onClose, tx: rawTx }: TxDetailModalProps) {
  const headingId = useId();
  const modalRef = useRef<HTMLDivElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useFocusTrap(modalRef, open);

  // Remember the element that opened the modal so focus can be restored on close.
  useEffect(() => {
    if (!open) return;
    if (typeof document !== "undefined") {
      openerRef.current = document.activeElement as HTMLElement | null;
    }
    return () => {
      const opener = openerRef.current;
      openerRef.current = null;
      if (opener && typeof opener.focus === "function" && document.contains(opener)) {
        opener.focus();
      }
    };
  }, [open]);

  // Hide background content from assistive technology while the modal is open.
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const modalEl = modalRef.current;
    const hidden: HTMLElement[] = [];

    const hideSiblings = (node: HTMLElement) => {
      let current: HTMLElement | null = node;
      while (current && current !== document.body) {
        const parent: HTMLElement | null = current.parentElement;
        if (!parent) break;
        for (const sibling of Array.from(parent.children)) {
          if (sibling === current || !(sibling instanceof HTMLElement)) continue;
          if (sibling.getAttribute("aria-hidden") === "true") continue;
          sibling.setAttribute("aria-hidden", "true");
          sibling.setAttribute("inert", "");
          hidden.push(sibling);
        }
        current = parent;
      }
    };

    if (modalEl) {
      hideSiblings(modalEl);
    }

    return () => {
      for (const el of hidden) {
        el.removeAttribute("aria-hidden");
        el.removeAttribute("inert");
      }
    };
  }, [open]);

  if (!open) return null;
  const tx = toView(rawTx);

  return (
    <div
      ref={modalRef}
      className="tx-detail-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
    >
      <div className="tx-detail-modal-header">
        <h2 id={headingId}>Transaction details</h2>
        <button type="button" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>

      <div className="tx-detail-modal-body">
        <Field label="Hash" value={tx?.hash} />
        <Field label="From" value={tx?.from} />
        <Field label="To" value={tx?.to} />
        <Field label="Value" value={tx?.value} />
        <Field
          label="Status"
          value={
            tx?.status ? (
              <span
                className={
                  isTerminalStatus(tx.status) ? "tx-status tx-status-terminal" : "tx-status"
                }
              >
                {tx.status}
              </span>
            ) : undefined
          }
        />
        <Field label="Label" value={tx?.label} />
        <Field label="To label" value={tx?.toLabel} />
        <Field label="Memo" value={tx?.memo} />
        <Field label="Callback URL" value={<SafeExternalLink url={tx?.callbackUrl} />} />
      </div>
    </div>
  );
}

export default TxDetailModal;
