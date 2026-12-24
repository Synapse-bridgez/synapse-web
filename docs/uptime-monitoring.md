---
title: Uptime and RPC-connectivity monitoring
description: Synthetic uptime and RPC-connectivity monitoring.
order: 11
---

The `CI` workflow proves the code builds. It says nothing about whether the
**deployed** site is serving right now, or whether the Soroban RPC provider it
depends on is reachable. This is the synthetic check for those two things.

## What is checked, and why the two are separate

`GET /api/health` performs a real `getHealth` call to the configured Soroban
endpoint and reports two independent states. On a healthy probe it responds
with `200`:

```json
{
  "status": "ok",
  "app": { "reachable": true },
  "rpc": {
    "reachable": true,
    "endpoint": "https://soroban-testnet.stellar.org"
  },
  "checkedAt": "2026-01-01T00:00:00.000Z"
}
```

`rpc.error` is present only when `rpc.reachable` is `false`, so a monitor
asserting on the healthy shape should not require it. When the RPC probe fails
the route responds with `503` and a body naming the failing dependency:

```json
{
  "status": "degraded",
  "app": { "reachable": true },
  "rpc": {
    "reachable": false,
    "endpoint": "https://soroban-testnet.stellar.org",
    "error": "RPC did not respond within 5000ms"
  },
  "checkedAt": "2026-01-01T00:00:00.000Z"
}
```

They are separate because they need **different responses**:

| State                  | Meaning                                | Who should look              |
| ---------------------- | -------------------------------------- | ---------------------------- |
| `app.reachable: false` | the deployment is not serving          | hosting / DNS / deploy       |
| `rpc.reachable: false` | the app is up, the RPC provider is not | provider, or a config change |

**The endpoint returns 503 with `status: "degraded"` when the RPC probe fails or
times out**, and 200 only when the RPC answers in time. Consumers read
`app.reachable` and `rpc.reachable` in the body to tell the two failures apart.

`getHealth` is used rather than a transaction simulation because it needs no
contract and no signature, so the check keeps working on a mock-data build with
nothing deployed.

The response is sent with `cache-control: no-store`. A cached `200` would hide
precisely the outage this exists to catch.

### Status codes

| Code  | When                                                                                                                                              |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `200` | the route ran and the RPC probe passed — `status: "ok"`, `rpc.reachable: true`                                                                    |
| `503` | the route ran but the RPC probe failed or timed out — `status: "degraded"`, `rpc.reachable: false`, and `rpc.error` naming the failing dependency |
| `5xx` | the route did not run: the deployment is down, or the handler itself threw. There is no JSON body to read in this case                            |

There is no 4xx: the route takes no input. A monitor should treat "not 200" as
a failure and read the JSON body's `rpc.reachable` / `rpc.error` to tell an app
outage apart from an RPC provider outage, which is what the alerting rules below
do.

## Alert rules

The thresholds below are defined in `lib/telemetry/alertRules.ts` and mirrored
in `.sentry-alerts.yml`. Those two files are the source of truth; this section
is a readable summary. `lib/telemetry/alertRules.test.ts` asserts that the rule
names match between the two files, so any drift is a CI failure.

### Error rate

| Rule                | Severity | Window | Min events | Max error ratio | Max error count |
| ------------------- | -------- | ------ | ---------- | --------------- | --------------- |
| Error rate critical | critical | 15 min | 20         | 5%              | 100             |
| Error rate warning  | warning  | 60 min | 50         | 1%              | 250             |

A rule is suppressed when fewer than `minEvents` errors are present in the
window — a 100% error rate on one request is not a signal.

### Web Vitals (p75)

| Rule              | Severity | Metric | Window | Min samples | Max p75 | Max regression   |
| ----------------- | -------- | ------ | ------ | ----------- | ------- | ---------------- |
| LCP p75 critical  | critical | LCP    | 30 min | 100         | 4000 ms | +50% vs baseline |
| LCP p75 warning   | warning  | LCP    | 60 min | 100         | 2500 ms | +25% vs baseline |
| INP p75 critical  | critical | INP    | 30 min | 100         | 500 ms  | +50% vs baseline |
| INP p75 warning   | warning  | INP    | 60 min | 100         | 200 ms  | +25% vs baseline |
| CLS p75 warning   | warning  | CLS    | 60 min | 100         | 0.1     | +25% vs baseline |
| TTFB p75 critical | critical | TTFB   | 30 min | 100         | 1800 ms | +50% vs baseline |

`maxP75` follows Google's published Core Web Vitals "needs improvement"
boundaries. The regression rule fires when `p75 > baseline × (1 + ratio)` and a
baseline exists; with no historical data only the absolute check applies.

## Scheduled check

`.github/workflows/uptime-check.yml` runs every 10 minutes and on manual
dispatch. It probes the page and the health route, then escalates only after
**3 consecutive failures**, because a single failure is usually a redeploy rather
than an outage. The consecutive-failure count is persisted on the tracking issue
itself, so the threshold survives between runs with no extra infrastructure.

Set the repository variable `UPTIME_TARGET_URL` to check a different deployment.
Dispatching manually with a `url` input overrides it, which is how the staging
outage test below is run.

To dispatch:

```bash
gh workflow run uptime-check.yml --repo Synapse-bridgez/synapse-web -f url=https://staging.example.com
```

## Alerting

The workflow opens (and comments on) a single GitHub issue labelled
`uptime-alert` rather than paging anyone directly. That is deliberate: it is
reviewable, has a history, and needs no secrets wired into a third party.

To get paged, point the real alerting at that issue or at the endpoint from an
external monitor — see below.

> **One-time setup:** the `uptime-alert` label has to exist in the repository
> before the first failure, or `gh issue create` fails. Create it with:
> `gh label create uptime-alert --color B60205 --description "Automated dashboard uptime alerts"`

## Telemetry alert rules

The uptime check above only knows whether the site and the RPC provider answer.
Error rates and page performance are covered by separate Sentry alert rules.

**Source of truth:** `ALERT_THRESHOLDS` in
[`lib/telemetry/alertRules.ts`](https://github.com/Synapse-bridgez/synapse-web/blob/main/lib/telemetry/alertRules.ts), mirrored in
[`.sentry-alerts.yml`](https://github.com/Synapse-bridgez/synapse-web/blob/main/.sentry-alerts.yml). The tables below are a copy. If
they disagree with those files, the files are right: change them first, then
update this page.

### Error rate

A rule is evaluated only once the window holds the minimum number of errors. It
then fires when either limit is exceeded.

| Rule                | Severity | Window | Minimum errors | Error ratio above | Error count above |
| ------------------- | -------- | ------ | -------------- | ----------------- | ----------------- |
| Error rate critical | critical | 15 min | 20             | 5%                | 100               |
| Error rate warning  | warning  | 60 min | 50             | 1%                | 250               |

### Web Vitals

A rule is evaluated only once the window holds the minimum number of page views.
It then fires when the 75th percentile (p75) exceeds the limit, or exceeds the
same route's historical p75 by more than the regression percentage. Without a
historical p75, only the limit applies.

| Rule              | Severity | Window | Minimum page views | p75 above | Regression above |
| ----------------- | -------- | ------ | ------------------ | --------- | ---------------- |
| LCP p75 critical  | critical | 30 min | 100                | 4000 ms   | 50%              |
| LCP p75 warning   | warning  | 60 min | 100                | 2500 ms   | 25%              |
| INP p75 critical  | critical | 30 min | 100                | 500 ms    | 50%              |
| INP p75 warning   | warning  | 60 min | 100                | 200 ms    | 25%              |
| CLS p75 warning   | warning  | 60 min | 100                | 0.1       | 25%              |
| TTFB p75 critical | critical | 30 min | 100                | 1800 ms   | 50%              |

The rules have to be created by hand in Sentry, where the shared defaults in
`.sentry-alerts.yml` also apply: a rule needs two consecutive breaches to fire,
and resolves after 24 hours without data. The
[telemetry README](https://github.com/Synapse-bridgez/synapse-web/blob/main/lib/telemetry/README.md) has the setup steps and the
reasoning behind each number.

## Recommended: an external monitor as the primary signal

The issue's guidance is right that the alerting belongs to a synthetic-monitoring
service rather than a bespoke backend. The GitHub-scheduled job above is a
useful backstop, but GitHub Actions schedules are frequently delayed under load
and can be skipped entirely, so they are not a reliable heartbeat for page-worthy
outages.

Configure the service of your choice against:

- **URL:** `https://<deployment>/api/health`
- **Interval:** 5 minutes
- **Alert when:** HTTP status is not 200 (a `503` means the RPC provider is
  down; the JSON body's `rpc.reachable` and `rpc.error` name the failing
  dependency, and any other non-200 means the app itself is down)
- **Alert after:** 2 consecutive failures, to sit alongside the workflow's 3

UptimeRobot, BetterStack, and Checkly all support a JSON body assertion of this
shape, so no custom backend is needed.

## Verifying a deliberate outage

Both failure modes are covered by unit tests, and the staging test is a manual
step:

1. **App down** — point the endpoint at a stopped deployment, or block the host.
   Expect `app.reachable: false` and no `200` from the route.
2. **RPC down** — deploy with a deliberately unreachable endpoint, for example
   `NEXT_PUBLIC_SOROBAN_RPC_URL=https://127.0.0.1:1`, or point the host at a
   network that blackholes the provider. Expect `503` with
   `rpc.reachable: false` and `status: "degraded"`.
3. **Recovery** — restore the endpoint and confirm the next check reports
   `status: "ok"`.

The unit tests for the timeout path cover a hung endpoint, which is the case
that matters most: an unbounded wait would make a hung provider look identical
to a healthy one.

## What this does not do

- It does not replace a real provider SLA or an on-call rotation. It tells you
  something is wrong and which of the two things it is.
- It does not check the dashboard's _correctness_, only that it loads and can
  reach RPC. Rendering regressions are what the visual regression pipeline
  (issue #158) is for.
