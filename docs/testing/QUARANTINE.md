# Flaky tests: detection, history, and quarantine

`npm test` passes a test that fails once and succeeds on a retry. That is the
point of the retry budget, and it is also a hole: a test that fails one run in
forty is not fixed, it is merely quiet, and a quiet failure is the hardest kind
to notice.

This document describes how a retried test is noticed, recorded, and eventually
made to answer for itself.

## The three verdicts

`scripts/test/flake-reporter.mjs` runs as a Vitest reporter alongside the
default one. It gives every test one of four verdicts:

| Verdict   | Meaning                                | Blocks merge?                   |
| --------- | -------------------------------------- | ------------------------------- |
| `passed`  | Green on the first attempt             | no                              |
| `flaky`   | Failed at least once, green by the end | no — but recorded and annotated |
| `failed`  | Still red after every retry            | **yes**, exactly as before      |
| `skipped` | Never ran (`it.skip`, or filtered out) | no — and not counted as a pass  |

The ordering inside `classify()` is the policy: a failure is decided _before_
retries are looked at. `retryCount: 2` with a final state of `failed` is a real
failure that was attempted three times, and it is reported as a real failure.

CI prints the two interesting cases in separate, labelled sections, and flaky
tests also get a `::warning` annotation so they appear on the pull request
itself rather than only in a log someone has to go looking for:

```
── flake report: FLAKY (green only after a retry) ──
   These did NOT fail the build, but each one is a real bug hiding behind a retry.
   ! components/ui/Badge.test.tsx :: Badge > renders the label  (retried 1x)
   31 tests: 29 passed, 1 flaky, 0 failed, 1 skipped.
```

## Seeing the truth underneath

Retries are on by default so one unlucky run does not block unrelated work. When
you want the suite's real first-attempt pass rate:

```bash
FLAKE_RETRY=0 npm test
```

A test that is green here and flaky above is a flake, by definition, and is the
thing to fix.

## The history

`docs/testing/flake-history.json` holds one entry per test. Each entry carries a
bounded window — the last 30 runs, one character each:

- `0` passed first time
- `1` flaky
- `2` failed

A test's flake rate is the number of `1`s divided by the window length. The
window is capped, so the file cannot grow without bound, and a test that is fixed
stops counting as chronic as its flaky observations age out.

Skipped tests contribute no observation at all. `it.skip` is not evidence of
health, and counting it as a pass would let a suite quietly stop testing itself
while its flake rate improved.

The nightly job (`.github/workflows/flake-history.yml`) runs the suite, folds the
result in, and opens a pull request with the updated history. Nothing is
auto-committed to `main`, so the history stays reviewable.

## Chronic offenders

A test is a chronic offender when it is flaky in at least **5** observations and
its rate reaches **10%**. Both halves matter. The rate alone would flag a test on
its second ever run; the observation floor alone would flag a test that flaked
once and then behaved for twenty runs.

An offender is not a failure. It is a demand for a decision.

## Quarantine

A chronic offender may keep flaking only if it has an entry in
`docs/testing/quarantine.json`:

```json
[
  {
    "id": "components/ui/Badge.test.tsx :: Badge > renders the label",
    "owner": "@someone",
    "issue": 173,
    "addedAt": "2026-09-28T00:00:00.000Z",
    "expiresAt": "2026-10-28T00:00:00.000Z",
    "note": "Badge reads a CSS media query; jsdom has no layout. Needs a jsdom matchMedia mock — tracked in #173."
  }
]
```

Every field is required. An entry missing an owner, an issue or an expiry is
rejected when the file is read, rather than being treated as a valid quarantine.
An incomplete entry would create a quarantine that nobody is accountable for,
which is worse than no quarantine at all.

### The expiry is the point

**There is no flag, setting or code path that makes a quarantine permanent.** When
`expiresAt` passes, the entry stops covering the offender and CI blocks again:

```
  30%  lib/__flake_demo__.test.ts :: demo > passes only after a retry  — quarantine EXPIRED 2026-10-10T00:00:00.000Z (@someone, #173)

  1 quarantined test(s) past their expiry date:
    lib/__flake_demo__.test.ts :: demo > passes only after a retry  expired 2026-10-10T00:00:00.000Z

::error::1 chronic offender(s) are not covered by an active quarantine.
```

To keep it, someone has to write a new expiry date with a reason. That is the
whole mechanism: "we will fix it later" has to be re-argued out loud on a
schedule instead of decaying into silence.

Thirty days is a sensible default expiry. A shorter one for anything customer
visible. An expiry in the past at review time is a rejection, not a formality.

## Adding a test to quarantine

Before adding an entry, confirm the test is a genuine chronic offender (≥ 5
flaky observations and ≥ 10 % flake rate). Run
`node scripts/test/flake-history.mjs --enforce` to see the current list.

1. **Open an issue** for the underlying cause if one does not already exist.
   The issue number is required; without it the entry is rejected by the
   parser.

2. **Add an entry** to `docs/testing/quarantine.json`. All six fields are
   required:

   ```json
   {
     "id": "<full test id — file path :: suite > test name>",
     "owner": "@your-github-handle",
     "issue": 123,
     "addedAt": "2026-11-25T00:00:00.000Z",
     "expiresAt": "2026-12-25T00:00:00.000Z",
     "note": "One sentence explaining the environmental cause and what the fix requires."
   }
   ```

   - **`id`** — copy the exact string printed by `flake-history --enforce`
     (the format is `<file> :: <describe block> > <it block>`).
   - **`owner`** — the GitHub handle of the person accountable for fixing it.
   - **`issue`** — the issue number (integer, no `#`).
   - **`addedAt`** — today's date in ISO 8601 UTC.
   - **`expiresAt`** — at most 30 days from `addedAt`; shorter for
     customer-visible paths. An expiry already in the past is rejected at
     review time.
   - **`note`** — name the environmental limit (missing jsdom API, real
     clock, third-party race, etc.) so the next reader understands the
     constraint without reading the test.

3. **Open a PR** with the new entry. The PR description must link the
   tracking issue. A reviewer must check that `expiresAt` is reasonable and
   that `owner` has agreed to own the fix.

4. **What happens on expiry**: when `expiresAt` passes, the entry no longer
   covers the offender and CI blocks again. Renewing the quarantine requires a
   new PR — there is no silent extension. See the previous section for the
   exact CI output you will see.

## Entry schema

This section documents the on-disk format of the two JSON files the quarantine
process reads. Both are plain JSON and are validated when read; a malformed
file exits with code `2` (see [Commands](#commands)).

### `docs/testing/quarantine.json`

A JSON array of quarantine entries. Every field is required and every entry
must be an object; an entry missing any field is rejected when the file is
read.

| Field       | Type    | Required | Meaning and allowed values                                                                                                                                   |
| ----------- | ------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`        | string  | yes      | The full Vitest test id, exactly as printed by `flake-history --enforce`: `<file path> :: <describe block> > <it block>`. Must match a test in the history.  |
| `owner`     | string  | yes      | GitHub handle of the person accountable for the fix, e.g. `"@someone"`.                                                                                      |
| `issue`     | integer | yes      | Tracking issue number, as a bare integer with no `#` prefix, e.g. `173`.                                                                                     |
| `addedAt`   | string  | yes      | ISO 8601 UTC timestamp of when the entry was added, e.g. `"2026-09-28T00:00:00.000Z"`.                                                                       |
| `expiresAt` | string  | yes      | ISO 8601 UTC timestamp after which the entry no longer covers the test. Must be in the future at review time; at most 30 days after `addedAt` by convention. |
| `note`      | string  | yes      | One sentence naming the environmental cause and what the fix requires.                                                                                       |

Minimal valid entry:

```json
{
  "id": "components/ui/Badge.test.tsx :: Badge > renders the label",
  "owner": "@someone",
  "issue": 173,
  "addedAt": "2026-09-28T00:00:00.000Z",
  "expiresAt": "2026-10-28T00:00:00.000Z",
  "note": "Badge reads a CSS media query; jsdom has no layout. Needs a jsdom matchMedia mock — tracked in #173."
}
```

**Adding an entry:** append the object to the array in
`docs/testing/quarantine.json` (see [Adding a test to quarantine](#adding-a-test-to-quarantine)
for the review process). **Removing an entry:** delete the object from the
array once the underlying fix has landed and the test is stable; the history
in `flake-history.json` keeps the test's past observations either way.

### `docs/testing/flake-history.json`

Written by `node scripts/test/flake-history.mjs` (and by the nightly
`.github/workflows/flake-history.yml` job, which opens a PR with the update).
It is the input to flake-rate calculation and chronic-offender detection: the
rate is the number of `1`s in a test's `window` divided by the window length,
and a test becomes a chronic offender at ≥ 5 flaky observations and ≥ 10 %
rate. It is also what `--enforce` checks quarantine entries against.

Top-level object:

| Field        | Type    | Meaning and allowed values                                                                                    |
| ------------ | ------- | ------------------------------------------------------------------------------------------------------------- |
| `version`    | integer | Schema version of the file. Currently `1`.                                                                    |
| `windowRuns` | integer | Maximum number of observations kept per test. Currently `30`; older observations are dropped from the window. |
| `updatedAt`  | string  | ISO 8601 UTC timestamp of the last fold-in.                                                                   |
| `runs`       | array   | Bounded list of recent run summaries, newest last.                                                            |
| `tests`      | object  | Map keyed by full test id (the same string used for `id` in `quarantine.json`).                               |

Each element of `runs`:

| Field    | Type    | Meaning and allowed values                                |
| -------- | ------- | --------------------------------------------------------- |
| `at`     | string  | ISO 8601 UTC timestamp of the run.                        |
| `commit` | string  | Git commit SHA the run was executed against.              |
| `tests`  | integer | Total number of tests observed in the run.                |
| `flaky`  | integer | Number of tests that were flaky in the run.               |
| `failed` | integer | Number of tests that failed after all retries in the run. |

Each value in the `tests` map:

| Field             | Type   | Meaning and allowed values                                                                                                                                                                |
| ----------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `file`            | string | Path of the test file, e.g. `"components/ui/Badge.test.tsx"`.                                                                                                                             |
| `window`          | string | Bounded observation window, one character per run, oldest first, at most `windowRuns` characters. Alphabet: `0` passed first time, `1` flaky, `2` failed. Skipped tests add no character. |
| `lastSeenAt`      | string | ISO 8601 UTC timestamp of the most recent observation.                                                                                                                                    |
| `lastFlakyAt`     | string | ISO 8601 UTC timestamp of the most recent `1` observation, or `null` if the test has never been flaky.                                                                                    |
| `lastFlakyCommit` | string | Commit SHA of the most recent `1` observation, or `null` if the test has never been flaky.                                                                                                |
| `lastFailedAt`    | string | ISO 8601 UTC timestamp of the most recent `2` observation, or `null` if the test has never failed.                                                                                        |

## Choosing between fixing and quarantining

Quarantine the test when the flake is a _known, bounded_ environment limitation —
a missing `jsdom` API, a fixed seed, a real race in a third-party library that
cannot be injected away. Write the note so the next reader understands the
limit without reading the test.

Fix the test when the cause is in code you own. If you can name the shared
mutable state, the real clock, the un-awaited promise, or the ordering
assumption, then it is a bug, and a retry is just refusing to look at it.

What not to do:

- **Raise the retry budget to make it go away.** `retry: 5` on a test that fails
  5% of the time makes CI slower and hides the signal. If a test needs five
  attempts, it needs a fix.
- **Quarantine with an issue number that will never be picked up.** The expiry
  will catch it; that is what it is for.
- **Delete the test.** A deleted test leaves its history behind, and the nightly
  job will report it as a stale entry rather than pretending it never existed.
- **Set `expiresAt` far in the future.** It works, and it defeats the mechanism.
  The reviewer for the quarantine PR is the last line of defence here.

## Commands

```bash
npm test                                         # retries on; prints the flake report
FLAKE_RETRY=0 npm test                           # no retries: the real first-attempt pass rate
node scripts/test/flake-history.mjs              # fold the last run in and report offenders
node scripts/test/flake-history.mjs --no-merge   # report without writing the history
node scripts/test/flake-history.mjs --enforce    # exit non-zero on an unquarantined offender
node scripts/test/flake-history.mjs --rate=0.05 --min-observations=10
```

Exit codes: `0` nothing to do, `1` an unquarantined chronic offender (with
`--enforce`), `2` a bad history or quarantine file.

Tuning: `--rate` and `--min-observations` change when a test becomes an
offender. `min-observations` is the one to raise if the offender list is noisy —
the history needs more runs before it is entitled to complain.

## Tuning the retry budget

`vitest.config.ts` sets `retry: 2`, so a test is attempted at most three times.
Vitest 3 retries immediately, with no delay between attempts, which suits this
suite: every test is a fast in-process unit test, and there is no shared
external state for a retry to wait on.

A test that needs to wait for a race to resolve needs a real clock injected, not
a sleep. A longer delay would only make the build slow before saying the same
thing.

`retry: 1` is defensible for a suite that is mostly stable. `retry: 0` is the
honest setting, and the history makes it survivable: every test is tracked, so
the first-attempt pass rate is a number you can watch rather than a mood.
