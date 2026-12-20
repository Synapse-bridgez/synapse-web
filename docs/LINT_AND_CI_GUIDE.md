# Lint and CI Guide

This guide covers how linting and continuous integration work in Synapse Core,
and how to reproduce CI locally before opening a pull request.

## Linting

Lint is enforced in CI and can be run locally with the project's lint script.
Run it before committing to catch the same problems CI will.

`test-fixtures/**` is excluded from the default `npm run lint` run (see the
`ignores` entry in `eslint.config.mjs`). The fixture at
`test-fixtures/lint-regression-fixture.ts` intentionally contains lint
violations, so a clean checkout should lint cleanly without it. To exercise the
regression coverage, run the dedicated check against the fixture explicitly:

```bash
npx eslint --no-ignore test-fixtures/lint-regression-fixture.ts
```

This is expected to report the fixture's intentional violations; the default
lint run should not.

## GitHub workflows

The workflows under `.github/workflows/` run lint, tests, and other checks on
every push and pull request. A red workflow means the change is not ready to
merge.

### i18n key check

`scripts/check-i18n-keys.mjs` (wired into CI via `package.json`) compares the
translation keys across `i18n/messages/*.json`. It reads the list of supported
locales from `i18n/config.ts` rather than globbing the directory, and fails
with a non-zero exit code naming the missing file path if a declared locale has
no corresponding file under `i18n/messages/`. If you add a locale to
`i18n/config.ts`, make sure its message file is committed too.

## Pre-push hook

The `.husky/pre-push` hook runs a subset of the CI checks before your push
leaves your machine, so obvious failures are caught early. Its shared helpers
live in `.husky/_lib.sh`. See the hook source at
[`.husky/pre-push`](../.husky/pre-push) for the exact commands.

To run the same checks by hand, invoke the commands the hook calls directly
(for example the lint and test scripts) from the repository root. Running them
manually is the recommended way to confirm a push will pass.

### Bypassing the hook

If the hook is genuinely wedged, the sanctioned escape hatch is to set
`SYNAPSE_HOOK_BYPASS` to a non-empty reason:

```

## Git hooks

This repository uses [Husky](https://typicode.github.io/husky/) to run checks automatically at key points in the git workflow. The hooks live in `.husky/`.

### pre-push hook

`.husky/pre-push` runs before every `git push`. It executes:

1. **`npm run typecheck`** — `tsc --noEmit` across the whole project. A type error in any file, whether staged or not, will block the push.
2. **`npm run test:unit`** — the full unit test suite. Browser E2E tests are explicitly excluded (they are CI-only; see `.husky/pre-push` for the scope note).

If either command fails, the push is aborted with a message telling you which check failed and how to reproduce it locally.

**Run the same checks manually** (before pushing, or to debug a failure):

```bash
npm run typecheck   # equivalent to: npx tsc --noEmit
npm run test:unit   # unit tests only, no E2E
```

**Skipping the hook** (not recommended for normal work):

```bash
git push --no-verify
```

Only skip when you have a deliberate reason (e.g. a draft push you intend to fix in a follow-up). CI runs the same checks and will catch regressions regardless.

### pre-commit hook

`.husky/pre-commit` runs before every commit and is kept fast so it does not slow down normal work. It executes:

1. **lint-staged** — Prettier and `eslint --fix` on staged files only. See `package.json`'s `lint-staged` config for the per-extension rules.
2. **`npm run typecheck`** — a fast typecheck so type errors are caught before the commit is created.

The full unit test suite is **not** run on commit; it runs in the pre-push hook instead.

**Run the same checks manually** (before committing, or to debug a failure):

```bash
npx lint-staged    # Prettier + ESLint --fix on staged files
npm run typecheck  # equivalent to: npx tsc --noEmit
```

**Skipping the hook** (not recommended for normal work):

```bash
git commit --no-verify
```

Only skip when you have a deliberate reason; CI runs the same checks and will catch regressions regardless.
