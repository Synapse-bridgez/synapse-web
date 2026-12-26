// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SCRIPT = path.resolve(__dirname, "generate-contributors.mjs");

// Preloaded into the script's process: serves a fixture instead of calling
// GitHub, and records how often the source is fetched and parsed.
const STUB = `
import { readFileSync, writeFileSync } from "node:fs";
const calls = { fetch: 0, parse: 0 };
globalThis.fetch = async () => {
  calls.fetch += 1;
  return {
    ok: true,
    json: async () => {
      calls.parse += 1;
      return JSON.parse(readFileSync("fixture.json", "utf8"));
    },
  };
};
process.on("exit", () => writeFileSync("calls.json", JSON.stringify(calls)));
`;

const pullRequest = (login: string | null, issues: number) => ({
  author: login ? { login } : null,
  closingIssuesReferences: { totalCount: issues },
});

describe("generate-contributors", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "contributors-"));
    mkdirSync(path.join(dir, "public"));
    writeFileSync(path.join(dir, "stub.mjs"), STUB);
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function run(nodes: ReturnType<typeof pullRequest>[]) {
    const read = (file: string) => JSON.parse(readFileSync(path.join(dir, file), "utf8"));
    writeFileSync(
      path.join(dir, "fixture.json"),
      JSON.stringify({ data: { repository: { pullRequests: { nodes } } } })
    );
    execFileSync(
      process.execPath,
      ["--import", pathToFileURL(path.join(dir, "stub.mjs")).href, SCRIPT],
      { cwd: dir, env: { ...process.env, GITHUB_TOKEN: "test-token" } }
    );
    return { output: read("public/contributors.json"), calls: read("calls.json") };
  }

  it.each([1, 100])("fetches and parses the source once for %i contributors", (count) => {
    const nodes = Array.from({ length: count }, (_, i) => pullRequest(`user-${i}`, 1));
    const { output, calls } = run(nodes);

    expect(output.contributors).toHaveLength(count);
    expect(calls).toEqual({ fetch: 1, parse: 1 });
  });

  it("totals pull requests per author and sorts by count, then login", () => {
    const { output } = run([
      pullRequest("zoe", 1),
      pullRequest("bob", 2),
      pullRequest(null, 5),
      pullRequest("amy", 1),
      pullRequest("bob", 3),
    ]);

    expect(output.contributors).toEqual([
      { login: "bob", mergedPullRequests: 2, issuesResolved: 5 },
      { login: "amy", mergedPullRequests: 1, issuesResolved: 1 },
      { login: "zoe", mergedPullRequests: 1, issuesResolved: 1 },
    ]);
  });
});
