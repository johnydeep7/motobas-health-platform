# 0.54.0

## A real bot check on the booking form, that can never stop a patient

The booking page now renders Cloudflare Turnstile (free) and the API asks Cloudflare whether the token is genuine.
It is the second opinion the owner approved on 2026-12-08; the silent challenge stays exactly where it was.

### What Turnstile changes

- A confirmed token raises the caller's ceiling to 40 booking attempts per address per 15 minutes (tier `TURNSTILE`),
  above the challenge's own 30.
- Everything else leaves the caller on the tier the challenge already gave them: no token, a widget that never
  loaded, a phone that was faster than the script, an expired or replayed token, a Cloudflare outage, a timeout.
  **No patient is ever refused a booking because of this layer** - the token only ever adds evidence.
- A token Cloudflare rejects is the one real signal here, so it is counted against the address in the rate-limit
  counters, and the booking still goes through.
- The widget is `interaction-only`: nothing appears unless Cloudflare decides this visitor has to do something.
- The script is loaded after the page is interactive and submitting never waits for it, so the form cannot become
  slower because of the check. A spent token is reset after each attempt so the next one is judged fresh.
- No domain move: one script on the page and one server-to-server call.

### Also

- The CSP now allows Cloudflare's script, frame and verify call, and nothing wider.
- `TURNSTILE_SECRET_KEY` (API) and `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (web, build time). Both empty means the widget is
  not rendered and the API skips the check.
- The temporary `/api/v1/diagnostics/error-check` route from 0.52.0 is gone.

Verified: typecheck, unit tests for every verdict (absent, passed, failed, unavailable, oversized token), 509 web
tests, both production builds, and one real booking on the live site from a phone-sized browser, deleted afterwards
in a single transaction with the slot it used.
