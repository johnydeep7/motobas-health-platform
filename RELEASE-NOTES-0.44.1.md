# 0.44.1

## Rate limits that hold, counted against the right address

The pre-launch review left two gaps open in the rate limiting. Both are closed here using what the free stack already
runs, with no paid service and no change to what a patient or a clinic sees.

- **The counter is shared, so a second instance and a restart cannot hand out a second allowance.** The counters used
  to live in one process: two API instances each kept their own count, and idling the service long enough to spin it
  down cleared every bucket. They now live in the platform database (Neon, same region as the API) as one row per
  bucket, incremented by a single atomic upsert, so every instance and every restart counts into the same place. The
  table is created on first use, which means a deployment works whether or not it runs migrations. `REDIS_URL` still
  takes precedence when a Redis exists, and a store that cannot be reached falls back to per-process counters with a
  warning in the log; a database problem can weaken a limit but never removes it.
- **The limit is counted against the visitor, not against a Cloudflare edge.** Two proxies append to
  `X-Forwarded-For` in front of the public hostnames: Cloudflare appends the visitor, and Render's load balancer
  appends the Cloudflare edge address it received the request from. Reading the last entry (what the API did) keyed
  every limit on an edge address that all visitors behind it share, and reading the first would let a caller pick its
  own bucket. The visitor is now the entry `CLIENT_IP_HOPS` from the end (2 by default), in the API and in the web
  middleware that signs the address for it. If the address it lands on is inside Cloudflare's published ranges the API
  logs a warning, so a wrong hop count is visible instead of silent.
- **`docs/OPERATIONS.md`** gains a short section on the address rule and on how to confirm it against a deployment:
  `SELECT key, count, reset_at FROM rate_limit_counters ORDER BY reset_at DESC LIMIT 5;` shows exactly which address
  each limit is keyed on.

Tests: unit coverage for the address rule (trusted position, prepended address ignored, signed web address wins,
normalization), and an integration case that runs two API processes against one database and shows they share a
bucket, that a prepended address does not buy a fresh one, and that a restarted instance still refuses inside the same
window.
