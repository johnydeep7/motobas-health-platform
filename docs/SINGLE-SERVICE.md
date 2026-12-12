# One service: the site and the API in a single free Render container

Prepared 2026-12-13. **Nothing here is deployed.** The change lives on the branch `single-service`, and this page is the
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

The awake window is **not** changed by this branch. Widening it is the owner's decision, and it is a one-line change in
`.github/workflows/warm-window.yml` (the `9` and `20` in `desired_state`) once the merged service has been watched for
a few days.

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
| CORS | Unchanged and still needed for non-browser callers; `WEB_ORIGIN` also drives the CSRF origin check, so it must be set on the merged service (it is copied from the API service, not re-typed). |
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
that it is impossible to exhaust. Watch Render's memory graph on the merged service for a day before widening the
window.

## Cold start

Unchanged in kind, slightly better in size. The API is the slow part: 36.6 s measured on the free instance on
2026-12-12 (on a path with no database work), against 1.6-1.7 s locally. The site boots in 0.2 s locally, a few seconds
on a free instance. So a merged cold start is roughly the API's own boot plus the site's, about 40 s, instead of the
API's 36.6 s followed by the site's 16.8 s. One wake-up instead of two, but the first visitor still waits on the API's
boot, which is the number worth attacking separately (lazy module loading, or a paid instance).

## The old API hostname

The installed Android build (1.0.6) calls `https://motobas-api.onrender.com/api/v1` directly, and a Render hostname
cannot be moved to another service. So that service is kept, and its start command becomes
`node apps/api/dist/legacy-forwarder.js`: a transparent proxy to the merged service, not a redirect, because a redirect
would bet on every client re-sending the method, body and headers on a 307/308 and would drop cookies belonging to the
old hostname. The destination is a fixed HTTPS origin from `FORWARD_TO`. The forwarder accepts only
canonical API paths, passes query parameters unchanged to the API, and rejects unexpected upstream redirects.

The forwarder is the one hop that could silently break rate limiting: the site would see the forwarder as the visitor.
It resolves the visitor with the API's own rule (`apps/api/src/common/client-ip.ts`), signs it with
`INTERNAL_PROXY_SECRET`, and the site's middleware trusts a correctly signed claim. Verified end to end: a login
request sent through the forwarder with `x-forwarded-for: 198.51.100.55, 172.70.10.5` was counted as
`198.51.100.55`.

It sleeps when nobody calls it, so it costs almost no instance hours. It must **not** be monitored: an UptimeRobot check
every five minutes would keep it awake all day and spend the hours the merge saved. The workflow is unchanged in this PR and still controls and probes both old endpoints.
The merged build does not depend on it. During cutover, use the manual monitor plan below instead.

## Cutover, in order

1. **Review the branch.** `git diff main...single-service`. CI (Sonar) runs on the pull request as usual.
2. **After cutover approval, stop the old automation before merging.** Suspend the existing Warm window workflow and
   any scheduled dispatches that call it. They would otherwise resume the old API monitor or probe its public hostname.
   Arrange manual control of the merged site monitor during the existing warm window, then merge to `main`.
3. **Sync the Blueprint** in Render (`Blueprints` → the Motobas blueprint → Manual sync). Two things change:
   - `motobas-web` gets the merged build and start command, `/healthz` as its health check, and the API's secrets copied
     with `fromService` (no value is re-typed).
   - `motobas-api` gets the forwarder start command, its own `/healthz`, and `DISABLE_AUTOMATION_JOBS` /
     `DISABLE_PATIENT_REMINDERS` so the old API cannot run the job runners next to the merged one.
4. **Watch the deploys.** `motobas-web` takes longer to build (API and site). If its build or health check fails, Render
   keeps the previous instance serving: the site stays up on the two-service layout and nothing is broken.
5. **Verify the merged service** (`https://motobas-web.onrender.com`):
   - `/healthz` → 200, `/` → 200 with the site, `/directory` → 200, `/api/v1/health` → 200
   - `/api/v1/announcements` → 200 and `/api/v1/public/patient-reminders/config` returns a public key (if it returns
     none, the Web Push keys did not copy and the reminder button will be missing)
   - a staff or admin login works (this is the check that `WEB_ORIGIN` copied: it drives the CSRF origin check)
   - `SELECT key FROM rate_limit_counters ORDER BY reset_at DESC LIMIT 5;` after a few minutes of traffic: keys must be
     visitor addresses, not a Cloudflare range and not a Render address
6. **Verify the forwarder**: `https://motobas-api.onrender.com/api/v1/health` → 200 and `/healthz` → 200.
7. **Switch the monitors manually.** Keep the old API monitor paused, set the site monitor to the merged service’s
   `/healthz`, and verify both monitors in UptimeRobot. Do not run the unchanged workflow after cutover.
8. **Watch Render's memory graph** for `motobas-web` for an hour of normal traffic, then a day. Above ~450 MB, roll back.

## Rollback

**Fast (minutes, no code):** Restore the old API deploy first, then restore the old web deploy. A web-only rollback
would still send the old web build through the forwarder, which points back at the web host. Render dashboard → `motobas-web` → Events → the deploy before the cutover → *Rollback to
this deploy*; the same on `motobas-api`. The old web deploy reads `API_INTERNAL_URL`, which still holds the public API
address in the dashboard, and every secret is unchanged, so the two-service layout comes back without an environment
edit. Two things to check afterwards: `motobas-api`'s start command is the old
`node scripts/migrate-deploy.mjs && node apps/api/dist/main.js` (a Blueprint sync can overwrite it, in which case set it
back in the dashboard), and remove `DISABLE_AUTOMATION_JOBS` / `DISABLE_PATIENT_REMINDERS` from `motobas-api` or its
reminders stay off. Verify the old API hostname serves the real API directly (including `/api/v1/health` and
a public API read), then restore the previous monitoring setup and scheduled dispatches.

**Clean (rebuild from source):** revert the merge commit on `main` and sync the Blueprint. Both services rebuild exactly
as they were.

## Retiring the forwarder

When no installed build calls the old hostname any more (a new APK is published and the few installs are updated), do
this in order:

1. In `render.yaml`, replace the seven `fromService` entries on `motobas-web` with the values themselves, sync, and
   confirm the site still works. Render resolves `fromService` from the other service, so deleting that service first
   would leave the merged one without a database URL.
2. Delete the `motobas-api` service in Render.
3. Remove the retired monitor in UptimeRobot. Any replacement warm-window workflow is a separate change.

## What this branch does not verify

- **Render's own numbers for the merged instance.** The memory figures are from this repository's code on a local
  machine with the same Node major; Render's 512 MB limit and 0.1 CPU are specifications, not measurements. The first
  real memory reading is step 8 of the cutover.
- **The merged cold start.** Not timed: the API's 36.6 s boot is the parent measurement, and the merged figure is
  arithmetic on top of it.
- **CPU contention.** A 0.1 CPU cap cannot be reproduced here; the merged service's throughput under load is unknown
  until it is measured on the deployed instance.
- **The Blueprint sync itself.** `fromService` and the health-check path changes are per Render's documentation, not
  observed on this account.
- **Behaviour under an OOM kill.** Not tested; the design's answer is the start order and the heap caps, not a guarantee.

## Recommendation

Do it, and keep the awake window at 11 hours until the merged service has been watched for a few days. The merge is
worth it for the instance hours, which are the binding constraint: it turns 11 awake hours into a comfortable 18, and it
removes the two-cold-start wake-up. It is not a capacity win, and the 512 MB container is the risk to watch: if the
memory graph climbs past ~450 MB under real traffic, the honest answer is that this box is too small for both apps and
the two-service layout (or a paid instance) is the right home.
