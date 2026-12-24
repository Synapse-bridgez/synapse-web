import { describe, it, expect } from "vitest";
import { CSV_COLUMNS, escapeCsvField, toCsv, toJson } from "./formatters";
import type { Transaction } from "@/lib/types";

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "550e8400-e29b-41d4-a716-446655440000",
    asset: "USDC",
    amount: 10.5,
    status: "COMPLETED",
    timestamp: 1700000000000,
    from: "GADDR1XXX",
    to: "GADDR2XXX",
    memo: "ref-001",
    callback_url: "https://api.example.com/cb",
    retries: 0,
    created_at: 1699999990000,
    ...overrides,
  };
}

describe("escapeCsvField", () => {
  it("returns plain value unchanged", () => {
    expect(escapeCsvField("hello")).toBe("hello");
    expect(escapeCsvField(42)).toBe("42");
  });

  it("wraps in quotes when value contains a comma", () => {
    expect(escapeCsvField("hello,world")).toBe('"hello,world"');
  });

  it("doubles internal quotes", () => {
    expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""');
  });

  it("wraps in quotes when value contains a newline", () => {
    expect(escapeCsvField("line1\nline2")).toBe('"line1\nline2"');
  });

  it("wraps in quotes when value contains a carriage return", () => {
    expect(escapeCsvField("a\rb")).toBe('"a\rb"');
  });

  it("handles empty string", () => {
    expect(escapeCsvField("")).toBe("");
  });

  it("handles a value that is only quotes", () => {
    // Two quotes double to four, then the field is wrapped in a pair of quotes.
    expect(escapeCsvField('""')).toBe('""""""');
  });
});

describe("toCsv", () => {
  it("produces a header row", () => {
    const csv = toCsv([]);
    const firstLine = csv.split("\n")[0];
    expect(firstLine).toContain("id");
    expect(firstLine).toContain("asset");
    expect(firstLine).toContain("amount");
    expect(firstLine).toContain("status");
  });

  it("produces one data row per transaction", () => {
    const csv = toCsv([makeTx(), makeTx({ id: "other-id" })]);
    const lines = csv.split("\n").filter(Boolean);
    expect(lines).toHaveLength(3); // header + 2 rows
  });

  it("includes tx field values", () => {
    const csv = toCsv([makeTx()]);
    expect(csv).toContain("550e8400");
    expect(csv).toContain("USDC");
    expect(csv).toContain("COMPLETED");
  });

  it("escapes memo fields with commas", () => {
    const csv = toCsv([makeTx({ memo: "a,b,c" })]);
    expect(csv).toContain('"a,b,c"');
  });

  it("escapes memo fields with embedded double quotes", () => {
    const csv = toCsv([makeTx({ memo: 'say "hi"' })]);
    expect(csv).toContain('"say ""hi"""');
  });

  it("escapes memo fields with newlines and carriage returns", () => {
    const csv = toCsv([makeTx({ memo: "line1\nline2" })]);
    expect(csv).toContain('"line1\nline2"');

    const csvCr = toCsv([makeTx({ memo: "a\rb" })]);
    expect(csvCr).toContain('"a\rb"');
  });

  it("escapes all string fields, not just memo", () => {
    const csv = toCsv([
      makeTx({
        id: 'id,"quoted"',
        asset: "US,DC",
        status: "COMP\nLETED",
        from: 'G"ADDR1',
        to: "GADDR2\nXXX",
      }),
    ]);
    expect(csv).toContain('"id,""quoted"""');
    expect(csv).toContain('"US,DC"');
    expect(csv).toContain('"COMP\nLETED"');
    expect(csv).toContain('"G""ADDR1"');
    expect(csv).toContain('"GADDR2\nXXX"');
  });

  it("keeps numeric fields unquoted", () => {
    const csv = toCsv([makeTx({ amount: 10.5, retries: 2 })]);
    const dataRow = csv.split("\n")[1];
    const fields = dataRow.split(",");
    expect(fields).toContain("10.5");
    expect(fields).toContain("2");
    expect(dataRow).not.toContain('"10.5"');
    expect(dataRow).not.toContain('"2"');
  });

  it("keeps headers and column order unchanged", () => {
    const csv = toCsv([makeTx()]);
    const header = csv.split("\n")[0];
    expect(header).toBe(
      "id,asset,amount,status,from,to,memo,callback_url,retries,created_at,timestamp"
    );
  });

  it("derives the header row from CSV_COLUMNS", () => {
    const header = toCsv([]).split("\n")[0];
    expect(header).toBe(CSV_COLUMNS.map((c) => c.header).join(","));
  });

  it("emits row values in CSV_COLUMNS order", () => {
    const tx = makeTx();
    const row = toCsv([tx]).split("\n")[1];
    const expected = CSV_COLUMNS.map(({ key }) => {
      const value = tx[key];
      return escapeCsvField(typeof value === "number" ? value : String(value ?? ""));
    }).join(",");
    expect(row).toBe(expected);
  });

  it("escapes callback_url with special chars", () => {
    const csv = toCsv([makeTx({ callback_url: 'https://x.com/cb?a=1&b="2"' })]);
    expect(csv).toContain('""2""');
  });

  it("handles empty array (header only)", () => {
    const csv = toCsv([]);
    const lines = csv.split("\n").filter(Boolean);
    expect(lines).toHaveLength(1);
  });

  it("handles large sets without error (chunked)", () => {
    const big = Array.from({ length: 1500 }, (_, i) => makeTx({ id: `id-${i}` }));
    const csv = toCsv(big);
    const lines = csv.split("\n").filter(Boolean);
    expect(lines).toHaveLength(1501); // header + 1500 rows
  });
});

describe("toJson", () => {
  it("returns valid JSON", () => {
    const json = toJson([makeTx()]);
    expect(() => JSON.parse(json)).not.toThrow();
  });

  it("includes all transaction fields", () => {
    const parsed = JSON.parse(toJson([makeTx()]));
    expect(parsed[0].id).toBe("550e8400-e29b-41d4-a716-446655440000");
    expect(parsed[0].asset).toBe("USDC");
    expect(parsed[0].status).toBe("COMPLETED");
  });

  it("annotates timestamps with ISO strings", () => {
    const parsed = JSON.parse(toJson([makeTx()]));
    expect(parsed[0].created_at_iso).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(parsed[0].timestamp_iso).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("handles empty array", () => {
    const parsed = JSON.parse(toJson([]));
    expect(parsed).toEqual([]);
  });

  it("preserves numeric types", () => {
    const parsed = JSON.parse(toJson([makeTx({ amount: 99.99, retries: 3 })]));
    expect(typeof parsed[0].amount).toBe("number");
    expect(typeof parsed[0].retries).toBe("number");
  });
});
