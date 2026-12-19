import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

const manifestPath = resolve(".next/build-manifest.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const initialFiles = [
  ...new Set([...(manifest.rootMainFiles ?? []), ...(manifest.pages?.["/"] ?? [])]),
].filter((file) => file.endsWith(".js"));
const totalBytes = initialFiles.reduce(
  (total, file) => total + statSync(resolve(".next", file)).size,
  0
);
const budgetBytes = 750 * 1024;

console.log(`Initial route JavaScript: ${(totalBytes / 1024).toFixed(1)} KiB / 750 KiB`);

const breaches = [];

if (totalBytes > budgetBytes) {
  breaches.push({
    name: "Initial route JavaScript",
    actualBytes: totalBytes,
    limitBytes: budgetBytes,
  });
}

const budgetConfigPath = resolve("bundle-budget.json");
if (existsSync(budgetConfigPath)) {
  const budgetConfig = JSON.parse(readFileSync(budgetConfigPath, "utf8"));
  const entries = Array.isArray(budgetConfig)
    ? budgetConfig
    : Array.isArray(budgetConfig?.entries)
      ? budgetConfig.entries
      : Array.isArray(budgetConfig?.budgets)
        ? budgetConfig.budgets
        : [];

  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const name = entry.name ?? entry.route ?? entry.asset ?? entry.id;
    const limit = entry.limit ?? entry.limitBytes ?? entry.maxBytes ?? entry.budget;
    if (name === undefined || limit === undefined) continue;

    const limitBytes = Number(limit);
    if (!Number.isFinite(limitBytes)) continue;

    let actualBytes;
    if (entry.actual !== undefined) {
      actualBytes = Number(entry.actual);
    } else if (entry.actualBytes !== undefined) {
      actualBytes = Number(entry.actualBytes);
    } else if (entry.file) {
      const filePath = resolve(".next", entry.file);
      actualBytes = existsSync(filePath) ? statSync(filePath).size : 0;
    } else if (entry.files && Array.isArray(entry.files)) {
      actualBytes = entry.files.reduce((total, file) => {
        const filePath = resolve(".next", file);
        return total + (existsSync(filePath) ? statSync(filePath).size : 0);
      }, 0);
    } else {
      continue;
    }

    if (!Number.isFinite(actualBytes)) continue;

    if (actualBytes > limitBytes) {
      breaches.push({ name: String(name), actualBytes, limitBytes });
    }
  }
}

if (breaches.length > 0) {
  for (const breach of breaches) {
    console.error(
      `Bundle budget exceeded: ${breach.name} — actual ${(breach.actualBytes / 1024).toFixed(1)} KiB, limit ${(breach.limitBytes / 1024).toFixed(1)} KiB`
    );
  }
  process.exitCode = 1;
}