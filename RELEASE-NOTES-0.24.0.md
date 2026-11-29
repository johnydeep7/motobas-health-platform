# 0.24.0

## Public directory page, shipped switched off
`/directory` now exists in the web app. It is behind `PUBLIC_DIRECTORY_ENABLED` and **off by default**, so nothing about the current site changes until the owner turns it on.

- With the flag off the page renders a short "not published yet" notice, carries `noindex`, and the nav link is hidden on the home and search pages.
- With the flag on it lists only what an admin has verified. It reads `GET /api/v1/directory/listings`, which never returns unverified rows, so turning the flag on cannot expose a place that has not been confirmed. Source URLs, notes, field status and conflicts stay in the admin screens.
- Filters by specialty and village, built from the verified rows that exist. Cards show kind, name, village, address and phone, with a call link; a local `01xxxxxxxxx` number becomes `tel:+201xxxxxxxxx` in the link while the number shown is the stored one.
- Empty states for both "nothing verified yet" and "no results for this filter", each pointing at the search page.
- The flag is read per request by the web server, so it can be turned on with a restart, no rebuild. `infra/Dockerfile.web` and `docker-compose.prod.yml` carry it as both build arg and runtime env.

## Search-engine hygiene
- `app/robots.ts`: `/admin`, `/staff`, `/provider`, `/manage-booking` and `/book` are disallowed for crawlers; a sitemap line is added when `NEXT_PUBLIC_SITE_URL` is set.
- `app/sitemap.ts`: `/`, `/search`, `/trust` and (only when enabled) `/directory`. Needs `NEXT_PUBLIC_SITE_URL`, otherwise it emits an empty sitemap.

## Directory data quality
- The importer now maps known label variants to one canonical value (`أطفال وحديثي ولادة` -> `أطفال وحديثي الولادة`, `أبيانه` -> `إبيانة`), so the public filter and the admin counts stop splitting into near-duplicates. Only these two label fields are normalized; names, phones and addresses are stored exactly as the source gave them. Re-importing an existing UNVERIFIED row applies the canonical label.
- Documented in `docs/DIRECTORY-SEED.md` together with the public page rules.

## Verified here
- `npm run typecheck` (contracts, api, web) passes.
- `npm run build:api` and `npm run build:web` pass. `/` and `/directory` are dynamic, `/robots.txt` and `/sitemap.xml` static.
- Full integration suite: **71/71** pass, including a new test for label normalization and the existing directory contract tests (unverified never public, verify makes it public, reject hides it, sources/notes never leave admin).
- `npm audit --omit=dev`: 0 vulnerabilities.
- Browser run at 390px and 1280px against a real API and a seeded database: flag off shows the notice with `noindex` and no nav link; flag on lists 3 verified places and hides the unverified one; the specialty filter narrows to 1; call links are `tel:+201012345678` and `tel:+20452987654`; enabled-with-nothing-verified shows the empty state; no horizontal overflow at either width; no console or failed-request errors; `/search` unchanged.

## Still not run
- Docker/compose (no Docker in this environment), real Telegram, real Paymob, real money/refunds, push to a device, native Android/iOS builds. Mobile screens remain typechecked only.
- The public page has never been seen by a real visitor: it needs the owner's go-ahead to switch on, and it will be empty until at least one listing is verified.
- Legal/tax review and an independent security review are still open.
