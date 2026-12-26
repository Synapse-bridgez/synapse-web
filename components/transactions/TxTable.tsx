"use client";
import { memo, useEffect, useMemo, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { CopyButton } from "@/components/ui/CopyButton";
import { AMBER, BG3, BORDER, DIM, MONO } from "@/lib/constants";
import { announce } from "@/lib/a11y/announce";
import { shortId, elapsed, formatAmount } from "@/lib/utils";
import { isTerminalStatus, type TransactionStatus } from "@/lib/soroban/types";
import type { Transaction } from "@/lib/types";

const PAGE_SIZE = 15;

// Module-scope comparator so the memoized sort in TxTable has a stable
// dependency list and is only re-run when the `txs` prop changes.
function compareTxs(a: Transaction, b: Transaction): number {
  return b.timestamp - a.timestamp;
}

interface TxTableProps {
  txs: Transaction[];
  onSelect: (tx: Transaction) => void;
  announcement?: string;
}

const HEADERS = ["TX ID", "ASSET", "AMOUNT", "FROM", "TO", "STATUS", "RETRIES", "AGE"];
const ROW_STYLE: CSSProperties = {
  cursor: "pointer",
  borderBottom: `1px solid ${BORDER}`,
  transition: "background 0.15s",
};
const CELL_STYLE: CSSProperties = { padding: "9px 8px" };
const FLEX_CELL_STYLE: CSSProperties = { display: "flex", alignItems: "center" };
const ID_STYLE: CSSProperties = {
  fontSize: 10,
  color: AMBER,
  fontFamily: MONO,
};
const COPY_BUTTON_STYLE: CSSProperties = { marginLeft: 4 };
const ASSET_STYLE: CSSProperties = {
  ...CELL_STYLE,
  fontSize: 10,
  color: "#ccc",
  fontFamily: MONO,
};
const AMOUNT_STYLE: CSSProperties = { ...ASSET_STYLE, color: "#fff" };
const ADDRESS_STYLE: CSSProperties = { ...ID_STYLE, color: DIM };
const RETRIES_STYLE: CSSProperties = { ...ASSET_STYLE, color: DIM, textAlign: "center" };
const AGE_STYLE: CSSProperties = { ...ASSET_STYLE, color: DIM };
const TERMINAL_ROW_STYLE: CSSProperties = { ...ROW_STYLE, opacity: 0.75 };

function rowStyleFor(status: TransactionStatus): CSSProperties {
  return isTerminalStatus(status) ? TERMINAL_ROW_STYLE : ROW_STYLE;
}

interface TxRowProps {
  tx: Transaction;
  onSelect: (tx: Transaction) => void;
}

function hasSameRenderedData(previous: TxRowProps, next: TxRowProps) {
  const previousTx = previous.tx;
  const nextTx = next.tx;

  return (
    previous.onSelect === next.onSelect &&
    previousTx.id === nextTx.id &&
    previousTx.asset === nextTx.asset &&
    previousTx.amount === nextTx.amount &&
    previousTx.from === nextTx.from &&
    previousTx.to === nextTx.to &&
    previousTx.status === nextTx.status &&
    previousTx.retries === nextTx.retries &&
    previousTx.timestamp === nextTx.timestamp
  );
}

const TxRow = memo(function TxRow({ tx, onSelect }: TxRowProps) {
  const handleKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(tx);
    }
  };

  return (
    <tr
      role="button"
      tabIndex={0}
      aria-label={`View transaction ${tx.id}`}
      onClick={() => onSelect(tx)}
      onKeyDown={handleKeyDown}
      style={rowStyleFor(tx.status)}
      onMouseEnter={(event) => (event.currentTarget.style.background = BG3)}
      onMouseLeave={(event) => (event.currentTarget.style.background = "transparent")}
      onFocus={(event) => (event.currentTarget.style.background = BG3)}
      onBlur={(event) => (event.currentTarget.style.background = "transparent")}
    >
      <td style={CELL_STYLE}>
        <div style={FLEX_CELL_STYLE}>
          <span style={ID_STYLE}>{shortId(tx.id)}</span>
          <CopyButton value={tx.id} label="Tx ID" style={COPY_BUTTON_STYLE} />
        </div>
      </td>
      <td style={ASSET_STYLE}>{tx.asset}</td>
      <td style={AMOUNT_STYLE}>{formatAmount(tx.amount)}</td>
      <td style={CELL_STYLE}>
        <div style={FLEX_CELL_STYLE}>
          <span style={ADDRESS_STYLE}>{tx.from.slice(0, 10)}…</span>
          <CopyButton value={tx.from} label="From address" style={COPY_BUTTON_STYLE} />
        </div>
      </td>
      <td style={CELL_STYLE}>
        <div style={FLEX_CELL_STYLE}>
          <span style={ADDRESS_STYLE}>{tx.to.slice(0, 10)}…</span>
          <CopyButton value={tx.to} label="To address" style={COPY_BUTTON_STYLE} />
        </div>
      </td>
      <td style={CELL_STYLE}>
        <Badge status={tx.status} />
      </td>
      <td style={RETRIES_STYLE}>{tx.retries}</td>
      <td style={AGE_STYLE} suppressHydrationWarning>
        {elapsed(tx.timestamp)}
      </td>
    </tr>
  );
}, hasSameRenderedData);

const CARD_STYLE: CSSProperties = {
  border: `1px solid ${BORDER}`,
  padding: "10px 12px",
  marginBottom: 8,
  cursor: "pointer",
  transition: "background 0.15s",
};
// Must be declared after CARD_STYLE: spreading it earlier hits the TDZ and
// throws when the module loads.
const TERMINAL_CARD_STYLE: CSSProperties = { ...CARD_STYLE, opacity: 0.75 };
const CARD_ROW_STYLE: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 8,
  marginBottom: 6,
};
const CARD_LABEL_STYLE: CSSProperties = {
  fontSize: 9,
  letterSpacing: "0.1em",
  color: DIM,
  fontFamily: MONO,
  flexShrink: 0,
};
const CARD_VALUE_STYLE: CSSProperties = {
  fontSize: 10,
  color: "#ccc",
  fontFamily: MONO,
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  textAlign: "right",
  minWidth: 0,
};

const TxCard = memo(function TxCard({ tx, onSelect }: TxRowProps) {
  return (
    <div
      onClick={() => onSelect(tx)}
      style={isTerminalStatus(tx.status) ? TERMINAL_CARD_STYLE : CARD_STYLE}
      onMouseEnter={(event) => (event.currentTarget.style.background = BG3)}
      onMouseLeave={(event) => (event.currentTarget.style.background = "transparent")}
    >
      <div style={CARD_ROW_STYLE}>
        <span style={CARD_LABEL_STYLE}>TX ID</span>
        <span style={CARD_VALUE_STYLE}>
          <span style={ID_STYLE}>{shortId(tx.id)}</span>
          <CopyButton value={tx.id} label="Tx ID" style={COPY_BUTTON_STYLE} />
        </span>
      </div>
      <div style={CARD_ROW_STYLE}>
        <span style={CARD_LABEL_STYLE}>ASSET</span>
        <span style={CARD_VALUE_STYLE}>{tx.asset}</span>
      </div>
      <div style={CARD_ROW_STYLE}>
        <span style={CARD_LABEL_STYLE}>AMOUNT</span>
        <span style={{ ...CARD_VALUE_STYLE, color: "#fff" }}>{formatAmount(tx.amount)}</span>
      </div>
      <div style={CARD_ROW_STYLE}>
        <span style={CARD_LABEL_STYLE}>FROM</span>
        <span style={CARD_VALUE_STYLE}>
          <span style={ADDRESS_STYLE}>{tx.from.slice(0, 10)}…</span>
          <CopyButton value={tx.from} label="From address" style={COPY_BUTTON_STYLE} />
        </span>
      </div>
      <div style={CARD_ROW_STYLE}>
        <span style={CARD_LABEL_STYLE}>TO</span>
        <span style={CARD_VALUE_STYLE}>
          <span style={ADDRESS_STYLE}>{tx.to.slice(0, 10)}…</span>
          <CopyButton value={tx.to} label="To address" style={COPY_BUTTON_STYLE} />
        </span>
      </div>
      <div style={CARD_ROW_STYLE}>
        <span style={CARD_LABEL_STYLE}>STATUS</span>
        <span style={CARD_VALUE_STYLE}>
          <Badge status={tx.status} />
        </span>
      </div>
      <div style={CARD_ROW_STYLE}>
        <span style={CARD_LABEL_STYLE}>RETRIES</span>
        <span style={CARD_VALUE_STYLE}>{tx.retries}</span>
      </div>
      <div style={{ ...CARD_ROW_STYLE, marginBottom: 0 }}>
        <span style={CARD_LABEL_STYLE}>AGE</span>
        <span style={CARD_VALUE_STYLE} suppressHydrationWarning>
          {elapsed(tx.timestamp)}
        </span>
      </div>
    </div>
  );
}, hasSameRenderedData);

export function TxTable({ txs, onSelect, announcement }: TxTableProps) {
  const [page, setPage] = useState(1);
  const [knownLength, setKnownLength] = useState(txs.length);
  if (txs.length !== knownLength) {
    setKnownLength(txs.length);
    setPage(1);
  }

  // The layout already mounts a live region; a second one here would read every
  // announcement twice.
  useEffect(() => {
    if (announcement) announce(announcement);
  }, [announcement]);

  // Sort once per `txs` identity. Parent re-renders (filter typing, selection
  // toggles, modal open/close) pass the same array and reuse this result.
  const sortedTxs = useMemo(() => [...txs].sort(compareTxs), [txs]);

  const totalPages = Math.max(1, Math.ceil(sortedTxs.length / PAGE_SIZE));
  const start = (page - 1) * PAGE_SIZE;
  const pageTxs = useMemo(() => sortedTxs.slice(start, start + PAGE_SIZE), [sortedTxs, start]);

  return (
    <div>
      {/* Mobile-first: below the md breakpoint (768px) the dense grid degrades to
          stacked cards so every column stays reachable without horizontal scroll. */}
      <div className="md:hidden">
        {pageTxs.map((tx) => (
          <TxCard key={tx.id} tx={tx} onSelect={onSelect} />
        ))}
        {sortedTxs.length === 0 && (
          <div
            style={{
              padding: 24,
              textAlign: "center",
              color: DIM,
              fontFamily: MONO,
              fontSize: 11,
            }}
          >
            no transactions match filter
          </div>
        )}
      </div>

      <div className="hidden md:block">
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ borderBottom: `1px solid ${BORDER}` }}>
              {HEADERS.map((header) => (
                <th
                  key={header}
                  style={{
                    padding: "8px",
                    textAlign: "left",
                    fontSize: 9,
                    letterSpacing: "0.1em",
                    color: DIM,
                    fontFamily: MONO,
                  }}
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageTxs.map((tx) => (
              <TxRow key={tx.id} tx={tx} onSelect={onSelect} />
            ))}
          </tbody>
        </table>
        {sortedTxs.length === 0 && (
          <div
            style={{
              padding: 24,
              textAlign: "center",
              color: DIM,
              fontFamily: MONO,
              fontSize: 11,
            }}
          >
            no transactions match filter
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            gap: 8,
            padding: "12px 0",
            fontFamily: MONO,
            fontSize: 10,
            color: DIM,
          }}
        >
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            style={{
              padding: "4px 10px",
              border: `1px solid ${BORDER}`,
              background: "transparent",
              color: page <= 1 ? DIM : AMBER,
              cursor: page <= 1 ? "default" : "pointer",
              fontFamily: MONO,
              fontSize: 10,
            }}
          >
            prev
          </button>
          <span>
            page {page} / {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            style={{
              padding: "4px 10px",
              border: `1px solid ${BORDER}`,
              background: "transparent",
              color: page >= totalPages ? DIM : AMBER,
              cursor: page >= totalPages ? "default" : "pointer",
              fontFamily: MONO,
              fontSize: 10,
            }}
          >
            next
          </button>
        </div>
      )}
    </div>
  );
}
