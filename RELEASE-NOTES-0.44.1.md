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
- **The limit is counted against the visitor, not against a Cloudflare edge.** The proxies in front of the public
  hostnames append to `X-Forwarded-For`: Cloudflare appends the visitor, and Render's fronting appends Cloudflare
  addresses after it (the live deployment showed two different edge addresses per request). Reading the last entry
  (what the API did) keyed every limit on an edge address that all visitors behind it share, and reading the first
  would let a caller pick its own bucket. The visitor is now the rightmost entry that is neither a Cloudflare edge
  address nor a private one, in the API and in the web middleware that signs the address for it; scanning from the
  right means a prepended address can never be chosen. If only edge addresses are present the API says so in the log.
- **`docs/OPERATIONS.md`** gains a short section on the address rule and on how to confirm it against a deployment:
  `SELECT key, count, reset_at FROM rate_limit_counters ORDER BY reset_at DESC LIMIT 5;` shows exactly which address
  each limit is keyed on.

Tests: unit coverage for the address rule (trusted position, prepended address ignored, signed web address wins,
normalization), and an integration case that runs two API processes against one database and shows they share a
bucket, that a prepended address does not buy a fresh one, and that a restarted instance still refuses inside the same
window.
