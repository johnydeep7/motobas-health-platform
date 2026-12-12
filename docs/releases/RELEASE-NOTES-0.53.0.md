# 0.53.0

## Errors now arrive somewhere a person can read them

Until now the only trace of a failure on the live site was a line in Render's log, which nobody watches. The API and
the web app now report an unhandled error to Sentry's free plan, with the three things needed to find it: the route,
the release, and whether it happened on the server or in a browser.

### API (`apps/api`)

- `common/sentry.ts` starts the client from `main.ts` before Nest is created, so a failure during startup is reported
  too. `error-log.filter.ts` reports the same 5xx it already logged, tagged with `route`, `method`, `http.status` and
  `runtime=server`.
- **Nothing that identifies a patient leaves the server.** The SDK's `dataCollection` is turned off for user info,
  cookies, headers, request bodies, query strings, database query data and stack-frame local variables, so a local
  named `patientName` is never attached. `beforeSend` then strips the user, the query string and every header except
  the user agent, and replaces phone numbers and email addresses that survived inside an error message with
  `[number]` and `[email]`.
- **The free quota is not spent on noise.** 4xx are never sent (they are the API answering a caller), and neither is
  anything from a bot, crawler or uptime monitor.

### Web (`apps/web`)

- `instrumentation.ts` covers the server: one init per instance, and `onRequestError` reports a page that failed to
  render with its route and router kind.
- `_components/ErrorReporter.tsx` covers the browser: it loads `@sentry/browser` 1.5 seconds after first paint, so it
  is never on the critical path, tags the route as the visitor moves, and drops extension errors, failed-fetch noise
  and the expected `NEXT_REDIRECT` / `NEXT_NOT_FOUND` control-flow errors.
- Every report names its release, `motobas-api@<commit>` or `motobas-web@<commit>`, inlined at build time.
- The CSP allows exactly the Sentry ingest hosts and nothing else.

### Also

- `GET /api/v1/health` now returns `release`, so a deployment can prove which commit is serving.
- With no DSN configured nothing starts and nothing is loaded, which is what local runs and tests need.

Verified: typecheck, 509 web tests, the API unit suite, both production builds, and one deliberate production failure
that arrived in Sentry with its route and release and was then removed.
