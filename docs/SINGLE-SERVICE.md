# One service: the site and the API in a single free Render container

In production since the cutover on 13 December 2026. `docs/DEPLOYMENT.md` is the day-to-day document; this one explains
why the layout is a single container, what it costs, and how to take it apart again if it has to come apart.

## Why

Render's free plan gives the workspace 750 instance hours a month. Two services meant every awake hour was paid twice:
11 awake hours a day cost about 669 of the 750, which is the whole reason the site used to sleep overnight.

One service costs one hour per awake hour:

| Layout | Awake window | Instance hours a month | Left of 750 |
|---|---|---|---|
| Two services | 09:00-20:00 (11 h) | ~669 | ~81 |
| One service | 09:00-20:00 (11 h) | ~334 | ~416 |
| One service | 09:00-03:00 (18 h) | ~547 | ~203 |
| One service | around the clock | ~730-744 | ~6-20 |

Around the clock fits only on paper: one extra awake hour a day costs 30 hours, so a deploy, a restart or a visitor
outside the window eats the margin. The awake hours are now governed by the uptime monitor rather than by a schedule;
the numbers and the levers are in `docs/DEPLOYMENT.md` under "The free plan".

## The shape

```
Render  :$PORT ──> next start            the site, and the only port Render exposes
                      │
                      ├── /api/v1/*  ──> rewrite ──┐
                      └── server-side render ──────┤
                                                   v
                                     127.0.0.1:4000  the API (loopback only)
```

`scripts/start-merged.sh` starts the API on loopback, waits for `/api/v1/health`, then replaces itself with
`next start` on `$PORT`. The API binds `API_HOST=127.0.0.1` and never sees the public port. The start script sets
`API_INTERNAL_URL` to the loopback API address for Next. The public rewrite is built with the same loopback address
(`apps/web/next.config.ts`).

Nothing about the trust chain between the two apps changes. The browser talks to one origin, so the session cookie
stays first-party and no CORS is involved; the site's middleware still resolves the visitor's address and signs it with
`INTERNAL_PROXY_SECRET`; the API still verifies that signature before a rate limit is counted. The only difference is
that the hop between them is loopback instead of the public internet, so it is faster, not weaker.

What a proxy hop could have broken, and where it stands:

| Concern | Status |
|---|---|
| Signed visitor address for rate limits | Unchanged. Verified end to end: a request with `x-forwarded-for: 203.0.113.77, 172.70.10.5` to `/api/v1/auth/login` landed in `rate_limit_counters` as `203.0.113.77`. |
| Cookies and sessions | Unchanged: same origin, same paths, first-party. |
| SSE / streaming | None exist. No `text/event-stream`, no `@Sse`, no long-poll in the API. |
| CORS | Unchanged and still needed for non-browser callers; `WEB_ORIGIN` also drives the CSRF origin check, so it must stay set on the merged service. |
| Security headers | Unchanged: the site's `headers()` (CSP and the rest) and the API's own headers are both still applied by the same code. |
| Body size limits | Unchanged: the API's 100 kB / 3 MB parsers are untouched and the request is piped, not buffered. |

## What the cutover left in place

| Thing | State |
|---|---|
| `motobas-web` | The only running service. Site and API in one container, auto-deploy on commit to `main`, health check `/healthz`. |
| `motobas-api` | Suspended by the owner. Serves nothing (503), auto-deploy **off**, last deploy `d8a7433`. Kept as the source of nine runtime settings and as the rollback target. Do not delete it before reading `docs/DEPLOYMENT.md` → "The nine settings that come from the old API service". |
| Scheduled jobs | Owned by the merged service: outbox dispatcher, booking expiry, daily digest, patient browser reminders. Both `DISABLE_AUTOMATION_JOBS` and `DISABLE_PATIENT_REMINDERS` are `"false"`. |
| `Warm window` workflow | Active, and its runs succeed (27 runs, the latest on 2026-12-18). It pauses and resumes the two UptimeRobot monitors to force the service to sleep outside 09:00-20:00 Cairo. |
| UptimeRobot | `motobas-web.onrender.com/` active on a 5-minute check (so the service no longer sleeps); `motobas-api.onrender.com` paused. |
| Mobile app | Version 1.0.10 (Android version code 12) points at `https://motobas-web.onrender.com/api/v1`. Builds 1.0.6 and earlier point at the suspended API host and cannot load data, book or sign in. |

## Memory and CPU: the numbers behind the shape

Measured on the merged code, Node 22.24, against a throwaway local PostgreSQL with the same migrations. Resident set
size from `/proc/<pid>/status`; peak is `VmHWM`.

| Process | Steady | Peak | Flags |
|---|---|---|---|
| API alone | 188-225 MB | 306-333 MB (boot) | `--max-old-space-size=160 --max-semi-space-size=8 --optimize-for-size` |
| Site alone (`next start`) | 135-151 MB | 160 MB (12 concurrent page renders) | `--max-old-space-size=160 --max-semi-space-size=4` |
| **Both, merged** | **339 MB** | **~385 MB worst moment** | as above |

The peak is why the start order matters. Both booting at once adds the API's 310 MB boot spike to the site's 150 MB:
about 470 MB of 512. Started in order, the API's spike is over before the site starts, and the worst moment is the API
settled at ~190 MB plus the site at ~150 MB.

There is deliberately no supervisor process. A Node process that only waits and watches costs about 57 MB, which on
this budget is the difference between a comfortable fit and a coin toss. Liveness is covered without one: if the site
exits, the container's main process is gone and Render restarts the service; if the API dies, the site keeps answering
but `/healthz` returns 503, and that is the path Render health-checks.

**CPU is the part that does not get better.** A free service gets 0.1 CPU, and merging shares one 0.1 between the
site's server-side rendering and the API instead of giving each its own. The API measured ~22 requests/s on its own
0.1 CPU in the 2026-12-10 load test; after the merge that ceiling is shared with page rendering. For today's traffic
(a handful of visitors) this is irrelevant, and the directory page's server-side work is the only heavy render. It
does mean the merged service is not a capacity improvement: it is an hours improvement that costs compute headroom.

Memory caveat: 339 MB of 512 leaves ~170 MB, and both processes have a 160 MB old-space cap, so a pathological burst
on both at once could still reach the limit. The honest reading is that it fits with real margin for the current site,
not that it is impossible to exhaust. The free plan has no memory graph, so
`GET /api/v1/platform-admin/system/memory`, behind the platform administrator session, reports the container's usage
and its peak since the instance started, next to the API process's heap.

## Cold start

The API is the slow part: 36.6 s measured on the free instance on 2026-12-12 on a path with no database work, against
1.6-1.7 s locally. The site boots in 0.2 s locally, a few seconds on a free instance. So a merged cold start is roughly
the API's own boot plus the site's, about 40 s, instead of the API's 36.6 s followed by the site's 16.8 s. One wake-up
instead of two, but the first visitor still waits on the API's boot, which is the number worth attacking separately
(lazy module loading, or a paid instance).

## What is measured on the deployed service, and what is not

Measured: the deployed container read 305 MB used of 512 MB a few minutes after a deploy, with a 393.7 MB peak since
the instance started and the API process at 183 MB RSS. The local figures held: the steady state is lower than the
339 MB measured locally, and the worst moment so far is a deploy boot rather than traffic.

Not measured:

- **A busy day.** A steady 380 MB would put the deploy boot peak within reach of 512 MB. Watch
  `/api/v1/platform-admin/system/memory` under ordinary traffic before widening the awake window.
- **The merged cold start.** Arithmetic on the API's 36.6 s boot, not timed.
- **CPU contention.** A 0.1 CPU cap cannot be reproduced locally; the merged service's throughput under load is
  unknown until it is measured on the deployed instance.
- **Behaviour under an OOM kill.** The answer is the start order and the heap caps, not a guarantee.

If memory climbs past ~450 MB under real traffic, the honest answer is that this box is too small for both apps, and
either the two-service layout or a paid instance is the right home.

## Taking it apart again

`docs/DEPLOYMENT.md` → "Rolling back" has the step-by-step, including the part that is easy to get wrong: stop the
merged job runners before resuming the old API, or two processes will send reminders at once. The short version is
suspend the runners, resume `motobas-api`, roll `motobas-web` back to the deploy before `ce2b3b96`, point the rewrite
at the public API if the rolled-back build carries the loopback address, verify, then restore the old API's uptime
monitor.

If the decision is to stay on two services, revert the merge on `main` and let the Blueprint sync rather than leaving
`render.yaml` describing a layout the workspace does not run.

## Required before deleting the old service

Replace the nine `fromService` references to `motobas-api` with values that live on the merged service, in the order
given in `docs/DEPLOYMENT.md`. Store secret values in Render, never as literals in the repository, and verify the
merged service after the change. Otherwise the next Blueprint sync cannot resolve the missing service, and the
rollback target is gone at the same moment.
