# One service: the site and the API in a single free Render container

Prepared 2026-12-13. **Nothing here is deployed.** The change lives on the branch `single-service-no-forwarder`, and this page is the
plan to apply it and the plan to undo it.

## Why

Render's free plan gives the workspace 750 instance hours a month. The site and the API are two services, so every
awake hour is paid twice: 11 awake hours a day costs about 669 of the 750, which is the whole reason the site sleeps
overnight and a visitor at 2 AM waits for a cold start.

One service costs one hour per awake hour:

| Layout | Awake window | Instance hours a month | Left of 750 |
|---|---|---|---|
| Two services (today) | 09:00-20:00 (11 h) | ~669 | ~81 |
| One service | 09:00-20:00 (11 h) | ~334 | ~416 |
| One service | 09:00-03:00 (18 h) | ~547 | ~203 |
| One service | around the clock | ~730-744 | ~6-20 |

Around the clock fits only on paper: one extra awake hour a day costs 30 hours, so any deploy, restart or a visitor
outside the window eats the margin. 18 hours a day is the shape that leaves a real buffer.

The awake window is **not** changed by this branch. Widening it is the owner's decision, after the merged service has been watched for a few days. The existing two-host workflow is not changed by this branch.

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
`next start` on `$PORT`. The API binds `API_HOST=127.0.0.1` and never sees the public port. The start script
sets `API_INTERNAL_URL` to the loopback API address for Next, overriding the Blueprint value for SSR and `/healthz`.
The public rewrite is built with the same loopback address.

Nothing about the trust chain between the two apps changes. The browser talks to one origin, so the session cookie stays
first-party and no CORS is involved; the site's middleware still resolves the visitor's address and signs it with
`INTERNAL_PROXY_SECRET`; the API still verifies that signature before a rate limit is counted. The only difference is
that the hop between them is loopback instead of the public internet, so it is faster, not weaker.

What a proxy hop could break, and what happened to it:

| Concern | Status |
|---|---|
| Signed visitor address for rate limits | Unchanged. Verified end to end: a request with `x-forwarded-for: 203.0.113.77, 172.70.10.5` to `/api/v1/auth/login` landed in `rate_limit_counters` as `203.0.113.77`. |
| Cookies and sessions | Unchanged: same origin, same paths, first-party. |
| SSE / streaming | None exist. No `text/event-stream`, no `@Sse`, no long-poll in the API. |
| CORS | Unchanged and still needed for non-browser callers; `WEB_ORIGIN` also drives the CSRF origin check, so it must be set on the merged service (Render copies it from the old API at sync). |
| Security headers | Unchanged: the site's `headers()` (CSP and the rest) and the API's own headers are both still applied by the same code. |
| Body size limits | Unchanged: the API's 100 kB / 3 MB parsers are untouched and the request is piped, not buffered. |

## Memory and CPU: the real numbers

Measured on the code in this branch, Node 22.24, against a throwaway local PostgreSQL (the same migrations and the same
Node major as production). Resident set size, from `/proc/<pid>/status`; peak is `VmHWM`.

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

**CPU is the part that does not get better.** A free service gets 0.1 CPU, and merging shares one 0.1 between the site's
server-side rendering and the API instead of giving each its own. The API measured ~22 requests/s on its own 0.1 CPU in
the 2026-12-10 load test; after the merge that ceiling is shared with page rendering. For today's traffic (a handful of
visitors) this is irrelevant, and the directory page's server-side work is the only heavy render. It does mean the
merged service is not a capacity improvement: it is an hours improvement that costs compute headroom.

Memory caveat: 339 MB of 512 leaves ~170 MB, and both processes have a 160 MB old-space cap, so a pathological burst on
both at once could still reach the limit. The honest reading is that it fits with real margin for the current site, not
that it is impossible to exhaust. Watch the merged service's own reading for a day before widening the window: the
free plan has no memory graph, so `GET /api/v1/platform-admin/system/memory`, behind the platform administrator
session, reports the container's usage and its peak since the instance started, next to the API process's heap.

## Cold start

Unchanged in kind, slightly better in size. The API is the slow part: 36.6 s measured on the free instance on
2026-12-12 (on a path with no database work), against 1.6-1.7 s locally. The site boots in 0.2 s locally, a few seconds
on a free instance. So a merged cold start is roughly the API's own boot plus the site's, about 40 s, instead of the
API's 36.6 s followed by the site's 16.8 s. One wake-up instead of two, but the first visitor still waits on the API's
boot, which is the number worth attacking separately (lazy module loading, or a paid instance).

## APK compatibility and cutover

Version 1.0.6 has `https://motobas-api.onrender.com/api/v1` built in. Once the old API is suspended, that APK cannot
load API data or book or sign in; there is no compatibility service. This variant packages version 1.0.8 (Android
version code 10) with `https://motobas-web.onrender.com/api/v1` in both EAS release profiles.

1. Confirm the install list and cutover with the owner. Build a signed APK from this branch with the existing EAS
   Android signing credentials: from `apps/mobile`, run `eas build --platform android --profile preview`. Verify the
   resulting APK's application ID is `com.motobas.health`, its version code is higher than the installed APK's, and
   its signer matches the installed APK. The phone must install this APK as an update; a different signer cannot
   upgrade the existing install. Do not uninstall by default. The new APK is not usable against the public web host
   until that host serves the merged API. No APK build or distribution is part of the PR.
2. Record both existing deploys and the Blueprint settings before merging. Render resolves the runtime settings
   from `motobas-api` inside the workspace during Blueprint sync; no one needs to export or re-enter the secrets.
   Keep the old service and its settings intact. Both `DISABLE_AUTOMATION_JOBS` and `DISABLE_PATIENT_REMINDERS`
   are set to `true` on the merged service during overlap. With Auto Sync enabled, merging can start the sync
   automatically; inspect Syncs and Deploys and use Manual sync only if no sync for that revision started.
3. Suspend the old Warm window workflow and any scheduled dispatches that call it. Handle monitors explicitly: make
   the web monitor check `/healthz` once live, and pause the old API monitor before retiring the old service.
4. Only after approval, merge and sync the Blueprint. Verify `/healthz`, `/api/v1/health`, `/`, `/directory`, an API
   directory read, account login, and the intended reminder configuration against the merged host. Check the new
   APK's directory and login locally on the owner's phone before retiring the old endpoint. Confirm that the signed
   IP received by the API still separates rate-limit buckets.
5. Leave the old API in place as the settings source and rollback target, with its monitor paused. Suspending
   the service is a separate step after verification. Once the old API is stopped, change both overlap flags
   in the Blueprint to `false` and verify the merged reminder and automation jobs. Updating only the dashboard
   would let the next Blueprint sync turn the flags back on. Watch merged RAM under ordinary traffic.

### Required before deleting the old service

Replace every `fromService` reference to `motobas-api` with an independently configured value on `motobas-web`.
Store secret values in Render, never as literals in the repository: mark those keys `sync: false` in the Blueprint
and verify their exact existing values are staged securely in Render. Sync and verify the merged service before
any deletion. Otherwise the next Blueprint sync cannot resolve the missing service, and rollback may also be lost.

## Rollback

Stop the merged API/job runners before reactivating the old API, so they do not both send. Resume the previous
`motobas-api` deploy with its original API start command, secrets and job settings. Verify its `/api/v1/health` and a
public directory read. Restore the previous `motobas-web` deploy and `API_INTERNAL_URL` pointing at the old API,
then restore the previous monitoring setup. If reverting from source, revert the PR and sync the prior Blueprint
rather than treating a service rollback as a Blueprint rollback. An APK built for the merged host can still use the
old web service's existing `/api/v1` rewrite if the restored service is healthy; verify on the phone. The legacy
APK becomes usable again only when the old API hostname serves the real API again.

## What this branch does not verify

- **Render's own numbers for the merged instance, under traffic.** Measured on the deployed free container on
  2026-12-13, a few minutes after a deploy and before the instance had served real traffic:
  `GET /api/v1/platform-admin/system/memory` (platform administrator session required) read the cgroup at 305 MB used
  of 512 MB, a 393.7 MB peak since the instance started, and an API process at 183 MB RSS. The local figures held: the
  steady state is lower than the 339 MB measured here, and the worst moment so far is a deploy boot rather than
  traffic. What is still unmeasured is a busy day: a steady 380 MB would put that boot peak within reach of 512 MB.
- **The merged cold start.** Not timed: the API's 36.6 s boot is the parent measurement, and the merged figure is
  arithmetic on top of it.
- **CPU contention.** A 0.1 CPU cap cannot be reproduced here; the merged service's throughput under load is unknown
  until it is measured on the deployed instance.
- **The Blueprint sync itself.** The runtime environment and health-check path still need verification on Render.
- **Behaviour under an OOM kill.** Not tested; the design's answer is the start order and the heap caps, not a guarantee.

## Recommendation

Do it, and keep the awake window at 11 hours until the merged service has been watched for a few days. The merge is
worth it for the instance hours, which are the binding constraint: it turns 11 awake hours into a comfortable 18, and it
removes the two-cold-start wake-up. It is not a capacity win, and the 512 MB container is the risk to watch: if the
memory graph climbs past ~450 MB under real traffic, the honest answer is that this box is too small for both apps and
the two-service layout (or a paid instance) is the right home.
