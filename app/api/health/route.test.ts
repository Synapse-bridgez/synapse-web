import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for the synthetic health endpoint's contract.
 *
 * The important property is the split between app availability and RPC
 * availability: a reachable app with a dead RPC must still return 200 and
 * `app.reachable: true`, otherwise an upstream provider outage would be
 * reported as the dashboard being down and send someone to the wrong incident.
 */

const REACHABLE = {
  reachable: true,
  endpoint: "https://rpc.example.com",
  latencyMs: 12,
  latestLedger: 99,
};
const UNREACHABLE = {
  reachable: false,
  endpoint: "https://rpc.example.com",
  error: "connection refused",
};

async function callRoute(getHealth: () => Promise<unknown>) {
  vi.resetModules();
  const warn = vi.fn();
  const debug = vi.fn();
  vi.doMock("@/lib/soroban/rpcHealth", () => ({ getHealth }));
  vi.doMock("@/lib/telemetry", () => ({ logger: { warn, debug, info: vi.fn() } }));

  const { GET } = await import("./route");
  const response = await GET();
  const body = await response.json();
  return { status: response.status, body, headers: response.headers, warn, debug };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("GET /api/health failure logging (#680)", () => {
  const failures: Array<[string, () => Promise<unknown>, string]> = [
    ["reports unreachable", async () => UNREACHABLE, "connection refused"],
    [
      "throws",
      async () => {
        throw new Error("probe exploded");
      },
      "probe exploded",
    ],
  ];

  it.each(failures)("writes one error line when the probe %s", async (_name, probe, message) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const { status } = await callRoute(probe);

    expect(status).toBe(503);
    expect(error).toHaveBeenCalledTimes(1);
    const entry = JSON.parse(error.mock.calls[0]![0] as string);
    expect(entry).toMatchObject({ check: "rpc", error: message });
    expect(Number.isNaN(Date.parse(entry.timestamp))).toBe(false);
  });

  it("writes no error line when healthy", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const { status } = await callRoute(async () => REACHABLE);

    expect(status).toBe(200);
    expect(error).not.toHaveBeenCalled();
  });
});

describe("GET /api/health", () => {
  it("returns 200 with both states reported when healthy", async () => {
    const { status, body } = await callRoute(async () => REACHABLE);

    expect(status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.app.reachable).toBe(true);
    expect(body.rpc.reachable).toBe(true);
    expect(body.rpc.latestLedger).toBe(99);
  });

  it("returns 503 naming the failing dependency when the RPC probe fails", async () => {
    const { status, body } = await callRoute(async () => UNREACHABLE);

    expect(status).toBe(503);
    expect(body.status).toBe("degraded");
    expect(body.app.reachable).toBe(true);
    expect(body.rpc.reachable).toBe(false);
    expect(body.rpc.error).toBe("connection refused");
    expect(body.dependency).toBe("rpc");
  });

  it("logs a warn line with the dependency name when the RPC probe fails", async () => {
    const { warn } = await callRoute(async () => UNREACHABLE);

    expect(warn).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        dependency: "rpc",
        ok: false,
        error: "connection refused",
        durationMs: expect.any(Number),
      }),
    );
  });

  it("logs a debug line with duration when the RPC probe succeeds", async () => {
    const { debug, warn } = await callRoute(async () => REACHABLE);

    expect(debug).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        dependency: "rpc",
        ok: true,
        durationMs: expect.any(Number),
      }),
    );
    expect(warn).not.toHaveBeenCalled();
  });

  it("forbids caching so an outage cannot be masked by a cached 200", async () => {
    const { headers } = await callRoute(async () => REACHABLE);

    expect(headers.get("cache-control")).toContain("no-store");
  });

  it("includes a timestamp for the alert payload", async () => {
    const { body } = await callRoute(async () => REACHABLE);

    expect(Number.isNaN(Date.parse(body.checkedAt))).toBe(false);
  });

  it("echoes the probed endpoint so a misconfiguration is visible", async () => {
    const { body } = await callRoute(async () => UNREACHABLE);

    expect(body.rpc.endpoint).toBe("https://rpc.example.com");
  });
});
