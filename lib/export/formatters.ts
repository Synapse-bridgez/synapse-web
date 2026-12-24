/**
 * Transaction export formatters (CSV and JSON).
 *
 * ## CSV column contract
 *
 * `toCsv` emits a header row followed by one row per transaction. The columns,
 * in order, are defined by {@link CSV_COLUMNS} and are part of this module's
 * public contract: downstream consumers (spreadsheets, import scripts) may rely
 * on both the header names and their position.
 *
 * | # | header         | source field              | type   |
 * |---|----------------|---------------------------|--------|
 * | 1 | `id`           | `Transaction.id`          | string |
 * | 2 | `asset`        | `Transaction.asset`       | string |
 * | 3 | `amount`       | `Transaction.amount`      | number |
 * | 4 | `status`       | `Transaction.status`      | string |
 * | 5 | `from`         | `Transaction.from`        | string |
 * | 6 | `to`           | `Transaction.to`          | string |
 * | 7 | `memo`         | `Transaction.memo`        | string |
 * | 8 | `callback_url` | `Transaction.callback_url` | string |
 * | 9 | `retries`      | `Transaction.retries`     | number |
 * | 10 | `created_at`   | `Transaction.created_at`  | number (epoch ms) |
 * | 11 | `timestamp`    | `Transaction.timestamp`   | number (epoch ms) |
 *
 * Numeric fields are written unquoted; string fields are escaped with
 * {@link escapeCsvField}; `null`/`undefined` values are written as empty fields.
 * Reordering, renaming or removing a column is a breaking change: import
 * `CSV_COLUMNS` instead of hard-coding headers so callers cannot drift.
 */
import type { Transaction } from "@/lib/types";

export interface CsvColumn {
  /** The `Transaction` field the column is read from. */
  readonly key: keyof Transaction;
  /** The header text written in the CSV header row. */
  readonly header: string;
}

/** Ordered CSV columns emitted by {@link toCsv}. See the module JSDoc. */
export const CSV_COLUMNS: readonly CsvColumn[] = Object.freeze([
  { key: "id", header: "id" },
  { key: "asset", header: "asset" },
  { key: "amount", header: "amount" },
  { key: "status", header: "status" },
  { key: "from", header: "from" },
  { key: "to", header: "to" },
  { key: "memo", header: "memo" },
  { key: "callback_url", header: "callback_url" },
  { key: "retries", header: "retries" },
  { key: "created_at", header: "created_at" },
  { key: "timestamp", header: "timestamp" },
] as const);

const CSV_HEADER_ROW = CSV_COLUMNS.map((column) => column.header).join(",");

/**
 * Escapes a single CSV field per RFC 4180, and neutralises spreadsheet formula
 * injection by prefixing values that start with = + - @ with a single quote.
 */
export function escapeCsvField(value: string | number): string {
  // Numeric fields are emitted unquoted and never formula-prefixed
  if (typeof value === "number") {
    return String(value);
  }
  let str = value;
  // Neutralise spreadsheet formula injection by prefixing values that start with = + - @
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  // RFC 4180: double embedded quotes and wrap if the field contains a comma, quote, newline, or carriage return
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function txToCsvRow(tx: Transaction): string {
  return CSV_COLUMNS.map(({ key }) => {
    const value = tx[key];
    if (typeof value === "number") {
      return escapeCsvField(value);
    }
    return escapeCsvField(value == null ? "" : String(value));
  }).join(",");
}

/**
 * Converts an array of transactions to a CSV string.
 * Uses chunked string building to avoid freezing the UI on large datasets.
 */
export function toCsv(txs: Transaction[]): string {
  const CHUNK = 500;
  const parts: string[] = [CSV_HEADER_ROW];

  for (let i = 0; i < txs.length; i += CHUNK) {
    const chunk = txs.slice(i, i + CHUNK);
    parts.push(chunk.map(txToCsvRow).join("\n"));
  }

  return parts.join("\n");
}

/**
 * Converts an array of transactions to a pretty-printed JSON string.
 * Timestamps are annotated with ISO strings for readability.
 */
export function toJson(txs: Transaction[]): string {
  const annotated = txs.map((tx) => ({
    ...tx,
    created_at_iso: new Date(tx.created_at).toISOString(),
    timestamp_iso: new Date(tx.timestamp).toISOString(),
  }));
  return JSON.stringify(annotated, null, 2);
}

/**
 * Triggers a browser download of the given content as a file.
 */
export function downloadBlob(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
