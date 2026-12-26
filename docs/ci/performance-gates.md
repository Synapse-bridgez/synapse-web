# Bundle-size and Lighthouse CI gates

Workflow: [`.github/workflows/performance.yml`](../../.github/workflows/performance.yml)
Bundle budget: [`bundle-budget.json`](../../bundle-budget.json), [`scripts/ci/bundle-budget.mjs`](../../scripts/ci/bundle-budget.mjs)
Lighthouse: [`lighthouserc.js`](../../lighthouserc.js)

## Bundle budget

After `next build`, the gate measures gzipped (level 9) sizes:

| Metric          | What it covers                                                        | Baseline | Budget |
| --------------- | --------------------------------------------------------------------- | -------: | -----: |
| `/` initial JS  | every `/_next/static/*.js` the prerendered `/` HTML loads up front    | 339.3 KB | 360 KB |
| `/` initial CSS | stylesheets the same HTML loads                                       |   2.7 KB |   8 KB |
| Total client JS | every chunk under `.next/static/chunks`, including lazily loaded ones | 356.9 KB | 380 KB |
| Largest chunk   | the single largest client chunk, which catches one heavy dependency   |  69.2 KB |  80 KB |

The gate reads the prerendered HTML rather than a build manifest, because
webpack and Turbopack (Next 16's default) write different manifest formats. To
budget a new static route, add it under `routes` in `bundle-budget.json`. The
gate fails if a budgeted route wasn't prerendered, so a typo can't silently
pass.

To preview overages locally without failing, pass `--dry-run`. Each metric over
budget is printed with its size, limit, and overage, and the exit code is 0.
CI does not pass the flag, so the gate still fails as before:

```bash
npm run build && node scripts/ci/bundle-budget.mjs --dry-run
```

**Raising a budget** is a normal change to `bundle-budget.json` in the PR that
needs the headroom. Say in the PR description what was added and why.

### Manual check: uncompressed initial JS

[`scripts/check-bundle-budget.mjs`](../../scripts/check-bundle-budget.mjs) does
not run in CI. It sums the **uncompressed** initial JS listed in
`.next/build-manifest.json` and fails above **750 KiB**, a limit hardcoded in the
script. It reads `bundle-budget.json` but only understands a list of entries, so
the budgets in the table above are not applied by it.

```bash
npm run build && node scripts/check-bundle-budget.mjs
```

## Lighthouse CI

`@lhci/cli` (pinned, run through `npx`) audits `/dashboard`, `/transactions`,
`/admin` and `/docs`, **3 times** each. `lighthouserc.js` sets no
`aggregationMethod`, so LHCI's default applies: an assertion passes if any of the
runs meets it.

**The score thresholds only warn; they do not fail the job.**

| Assertion         | Threshold | Level     | Baseline median |
| ----------------- | --------: | --------- | --------------: |
| Performance       |    ≥ 0.90 | warn      |             100 |
| Accessibility     |    ≥ 0.90 | warn      |  96 (see below) |
| Best practices    |    ≥ 0.90 | warn      |             100 |
| SEO               |    ≥ 0.90 | warn      |             100 |
| Errors in console |         0 | warn      |               – |
| HTTP status code  |       2xx | **error** |               – |

Largest Contentful Paint, Total Blocking Time and Cumulative Layout Shift are in
the reports but have no thresholds of their own.

The baseline was measured with the desktop preset on a local production build
(`next start`). The one pre-existing accessibility failure is `color-contrast`.
Fixing baseline findings is out of scope for #155 and tracked as follow-up.

### Which deployment is audited

| Job                         | Runs on                                           | Target                                                              |
| --------------------------- | ------------------------------------------------- | ------------------------------------------------------------------- |
| **Lighthouse CI**           | every PR and push to `main`                       | the PR's own production build, served by `next start` on the runner |
| **Lighthouse CI (preview)** | `deployment_status` = success, non-production env | intended to be the preview URL; not working, see below              |

The preview job does not audit the preview deployment today. It passes the URL
as `LHCI_BASE_URL`, but `lighthouserc.js` reads `LIGHTHOUSE_ORIGIN`, so the audit
still targets `localhost`. Do not rely on it as a gate.

Browsable HTML reports come from the separate
[`lighthouse.yml`](../../.github/workflows/lighthouse.yml) workflow, which audits
the PR and its base, uploads the reports as artifacts, and comments on the PR.

## Making it required

In **Settings → Branches → `main` → Require status checks**, add **`Bundle
budget`**. Requiring **`Lighthouse CI`** as well only blocks PRs whose audited
routes fail to load, because the scores are warnings.

## Deliberate-regression verification

When the gates were introduced, `components/Shell.tsx` was changed on a local
branch to import ~150 KB of incompressible data and block the main thread for
600 ms at module load. After a rebuild, the bundle gate failed:

```
Bundle budget   ❌  / initial JS 489.0 KB > 360.0 KB, total JS 506.5 KB > 380.0 KB,
                    largest chunk 161.0 KB > 80.0 KB
```

Lighthouse performance also dropped to 0.77. With today's config that is a
warning, not a failure.

Reverting the change brought the bundle gate back to passing.

Reproduce it locally:

```bash
npm run build && node scripts/ci/bundle-budget.mjs
CHROME_PATH=$(which google-chrome) npx @lhci/cli@0.15.1 autorun
```
