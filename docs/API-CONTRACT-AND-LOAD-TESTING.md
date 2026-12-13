# API contract and load testing

Two different questions, two different tools.

| Tool | Question it answers | Lives in |
|---|---|---|
| [Bruno](https://www.usebruno.com) | Does the API still answer the way the web app and the patient app expect, path by path? | `quality/api-contract/motobas` |
| [k6](https://k6.io) | How does the API behave when a town uses it at once, and how fast does one patient journey answer? | `quality/e2e/load` |

Neither tool is vendored. Both are installed by version: Bruno through `@usebruno/cli@4.4.0`, k6 through the release
archive for `K6_VERSION`. There is no paid Bruno tier and no Grafana Cloud in either path.

## The Bruno collection

The collection is plain text inside the repository, one folder per area:

| Folder | What it covers |
|---|---|
| `01-public-directory` | Home filters, service search, directory search, a place page, a clinic page, the sitemap, today's slots |
| `02-booking` | The silent challenge, a direct booking, a replayed request, a taken slot, a malformed phone number |
| `03-patient-tracking` | The tracking page, a reschedule, a cancel, the booking after the cancel, a wrong token |
| `04-clinic-staff` | Sign-in with the cookie session, `/auth/me`, the CSRF refusal, the day screen, a request booking, confirming it, cancelling it |
| `05-admin` | Administrator sign-in, the overview, branches, review queues, directory places, security status |

Assertions check the status **and** the fields the screens read: the shape of `bySpecialty`, the management token,
`confirmedStartAt`, the booking appearing on the clinic's day, the tracking page never returning a patient's name or
phone. A request that answers 200 with the wrong body fails.

### No secrets in the collection

The environment files hold only a base URL and test identifiers. The two test passwords are declared as Bruno secret
variables and supplied at run time, and the runner generates them per run, so nothing sensitive is written to the
repository or to a report.

### Run it locally

```bash
npm ci
npm run build:api

# a throwaway PostgreSQL, the same image CI uses
npm run test:db:up
export DATABASE_URL='postgresql://motobas:motobas@127.0.0.1:55432/motobas?schema=public'

# boots the built API on 4210, writes the fixtures, runs the collection, stops the API
node quality/api-contract/run.mjs
```

The runner (`quality/api-contract/run.mjs`) needs no arguments beyond `DATABASE_URL`. `BRU_BIN` overrides the Bruno
command when you already have the CLI installed (`BRU_BIN=bru node quality/api-contract/run.mjs`); without it the
runner uses `npx --yes @usebruno/cli@4.4.0`. The junit report lands in `api-contract-report/`.

The seed (`quality/api-contract/seed.mjs`) writes one clinic with a direct-booking and a request-mode service, five
slots on tomorrow's Cairo date, three directory places, one receptionist and one platform administrator. It refuses a
database that is not local unless `ALLOW_LIVE_TEST_DB=1` is set deliberately.

To click through the collection in the Bruno app instead, open `quality/api-contract/motobas`, pick the `local`
environment, start the API yourself (`node apps/api/dist/main.js` with the environment the runner uses), and supply
`staffPassword` and `adminPassword` in the environment.

### Run it in CI

`.github/workflows/api-contract.yml` runs on every pull request into `main`, every push to `main`, and by hand. It
starts a PostgreSQL service, applies the migrations, builds the API, installs the Bruno CLI, runs the same
`run.mjs`, publishes the count in the run summary and keeps the junit report as an artifact for seven days.

A red run means one of the requests the screens depend on changed shape. The report names the request and the
assertion that failed; the job does not touch the live site or the live database.

## The k6 scripts

```bash
# smoke: one patient journey, every step asserted, pass or fail
# The site and the API are one Render service now, so this is the merged host; motobas-api is suspended.
k6 run quality/e2e/load/smoke.js \
  -e BASE=https://motobas-web.onrender.com/api/v1 \
  -e SLOT_DATE=2026-12-12

# peak: a busy evening for a small town, three scenarios at once
k6 run quality/e2e/load/peak.js \
  -e BASE=https://motobas-web.onrender.com/api/v1 \
  -e SLOT_DATE=2026-12-12 \
  -e HOLD=5m
```

`SLOT_DATE` is a date the clinic publishes slots on. Against a local database, the seed's output prints it; against
the live site, read it from the clinic page or the admin day screen.

**What the numbers mean.** A run against the live site measures the free Render host, not the application. That
instance saturates at roughly 22 requests per second whatever the code does, so a run that reaches that ceiling has
measured the hosting plan. That figure came from the API on a service of its own; the merged service shares its one
0.1 CPU with the site's server-side rendering, so expect less than 22, and treat any ceiling you find as the plan's.
The API also rate-limits per source address (the directory allows 240 requests a minute
per path, bookings 60 per 15 minutes), so one runner measures that guard too. More than one machine, as
`.github/workflows/load-fanout.yml` does with eight runners, is how the totals are raised; the aggregate is the server
measurement.

`quality/e2e/load/README.md` repeats that in one paragraph, where someone opening the folder will see it.

### Run it in CI

`.github/workflows/load-smoke.yml` is by hand only (`workflow_dispatch`): pick `smoke.js` or `peak.js`, and the job
builds the API against a throwaway database, seeds it, starts it and runs the script. The k6 summary is kept as an
artifact.

### Never by accident

The peak run writes bookings and reads every public page. Run it against the live site only when someone asked for
it, and remember the live site is shared: `AGENTS.md` says the same about migrations and data changes.

## Adding to either tool

- A new contract request: put it in the folder for its area with the next `seq`, assert the status and the fields the
  screen reads, and keep the query string in the `url` line (the CLI build in use drops a `params:query` block).
- A new load scenario: add it as its own `exec` and `scenario` entry, keep it under the per-address limits, and
  cancel whatever it books.
