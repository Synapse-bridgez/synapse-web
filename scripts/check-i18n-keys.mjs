/**
 * Assert that `i18n/messages/es.json` has exactly the same key set as `en.json`.
 *
 * A missing key makes Spanish users see English fallbacks; an extra key is dead
 * text that no translator will ever see. Translations do not have to be complete,
 * only present: this checks key parity, not translation quality.
 *
 *     node scripts/check-i18n-keys.mjs
 *
 * Keys are compared as dotted paths (`Shell.tabs.dashboard`). Leaf values are
 * strings or arrays; anything else under an object is recursed into.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Read the supported locale list from `i18n/config.ts` without a TypeScript
 * runtime: extract the `locales` array literal and pull out its string entries.
 *
 * @returns {string[]} declared locale codes, e.g. ["en", "es"]
 */
export function readDeclaredLocales() {
  const configPath = join(REPO_ROOT, "i18n/config.ts");
  const source = readFileSync(configPath, "utf8");
  // Match `LOCALES = [...]` or `locales: SomeType = [...]` - the type annotation is optional.
  // We split the match into two steps to avoid a quantifier chain that eslint-plugin-security
  // flags as potentially catastrophic: first find the identifier, then extract the bracket body.
  const declarationMatch = source.match(/\bLOCALES\b[^=]*=\s*\[([^\]]*)\]/i);
  if (!declarationMatch) {
    throw new Error(`Could not find a \`locales\` array in ${configPath}`);
  }
  const locales = [...declarationMatch[1].matchAll(/["'`]([^"'`]+)["'`]/g)].map((m) => m[1]);
  if (locales.length === 0) {
    throw new Error(`No locales declared in ${configPath}`);
  }
  return locales;
}

/**
 * @param {unknown} node
 * @param {string} [prefix]
 * @returns {string[]} sorted dotted leaf paths
 */
export function flattenKeys(node, prefix = "") {
  if (node === null || typeof node !== "object" || Array.isArray(node)) {
    return prefix ? [prefix] : [];
  }
  return Object.entries(node).flatMap(([key, value]) =>
    flattenKeys(value, prefix ? `${prefix}.${key}` : key)
  );
}

/**
 * @param {string[]} enKeys
 * @param {string[]} esKeys
 * @returns {{missing: string[], extra: string[]}} missing from es, extra in es
 */
export function diffKeys(enKeys, esKeys) {
  const en = new Set(enKeys);
  const es = new Set(esKeys);
  return {
    missing: enKeys.filter((key) => !es.has(key)).sort(),
    extra: esKeys.filter((key) => !en.has(key)).sort(),
  };
}

function main() {
  const locales = readDeclaredLocales();
  const missingFiles = locales
    .map((locale) => join(REPO_ROOT, "i18n/messages", `${locale}.json`))
    .filter((filePath) => !existsSync(filePath));

  if (missingFiles.length > 0) {
    console.error(
      [
        `i18n key check FAILED — ${missingFiles.length} declared locale file(s) missing.`,
        "Add the missing file(s) under i18n/messages/ so every declared locale exists:",
        "",
        ...missingFiles.map((filePath) => `- missing locale file: ${filePath}`),
      ].join("\n")
    );
    process.exit(1);
  }

  const load = (locale) =>
    flattenKeys(
      JSON.parse(readFileSync(join(REPO_ROOT, "i18n/messages", `${locale}.json`), "utf8"))
    );
  const baseKeys = load("en");
  const failures = [];

  for (const locale of locales) {
    if (locale === "en") continue;
    const { missing, extra } = diffKeys(baseKeys, load(locale));
    if (missing.length === 0 && extra.length === 0) continue;
    failures.push(
      [
        `i18n key check FAILED — ${locale}.json: ${missing.length} missing, ${extra.length} extra.`,
        `Add or remove these keys in i18n/messages/${locale}.json so it matches en.json.`,
        "",
        ...missing.map((key) => `- missing in ${locale}.json: ${key}`),
        ...extra.map((key) => `- extra in ${locale}.json (not in en.json): ${key}`),
      ].join("\n")
    );
  }

  if (failures.length === 0) {
    console.log(`i18n keys OK — ${locales.filter((l) => l !== "en").join(", ")} match en.json.`);
    return;
  }

  console.error(failures.join("\n\n"));
  process.exit(1);
}

if (process.argv[1]?.endsWith("check-i18n-keys.mjs")) {
  try {
    main();
  } catch (error) {
    console.error(`i18n key check failed:\n  ${error?.message ?? error}`);
    process.exit(1);
  }
}
