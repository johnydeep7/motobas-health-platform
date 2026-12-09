# 0.45.0

## Noticing, and a second lock on the account that opens everything

Three things the platform could not do: say anything when someone was attacking it, keep its dependencies current
without breaking the pipeline, and protect the one account whose password opens every clinic's data.

### The platform now notices

A failed login, a locked account, a refused administrator login, a wrong second-factor code and every request the rate
limiter turns away are recorded in a new `security_events` table: one row per kind, route, address hash and minute,
with a count. The writes are buffered for ten seconds and folded, so an attack cannot turn itself into a write flood
against the free database, and the address is kept as a salted hash rather than a log of who visited.

The admin panel gets a new tab, «الأمان والتنبيهات», that shows the counts for the last fifteen minutes and the last
day, the routes that were refused most, and a red banner on the panel itself when a threshold is crossed.

The threshold itself lives in one file, `ops/security-watch.json`, and two readers share it: the API, and a new GitHub
Actions job that counts the same rows straight from the database every hour and **fails its run** when a number is
crossed, which is what puts a message in the owner's inbox. It reads the database instead of the API on purpose: the
free API host sleeps, and a sleeping server cannot report that it is under attack. No new service, no paid tier, and
nothing new to watch.

### The administrator account has a second factor

The password is no longer the only thing between the internet and every clinic's patient data, once the owner turns the
factor on. الأمان والتنبيهات → ابدأ التفعيل shows a QR code; the owner scans it with any authenticator app, types the
six-digit code, and receives ten recovery codes, shown once. Nothing is enforced until that code is accepted, so a
half-finished enrolment cannot lock anybody out, and password-only sign-in keeps working until it is finished.

Once on: the password buys a ten-minute challenge instead of a session, the code (or a recovery code) completes the
sign-in, a code cannot be used twice, recovery codes are single use, and turning the factor off needs a working code
rather than just an open session. The escape hatch if the phone and the printed codes are both lost is written down in
`docs/OPERATIONS.md`, along with the SQL an operator runs after confirming it is really the owner.

The TOTP implementation is forty lines against `node:crypto` rather than a new dependency, checked against the RFC 6238
test vectors, because the process that verifies a second factor is the last place to widen the supply chain.

### Dependencies

- `argon2` 0.41.1 → 0.45.2, `class-validator` 0.14.2 → 0.15.1, `ioredis` 6.1.0 → 6.1.1, `next` 16.4.6 → 16.5.0: the full
  pipeline (API integration suite, web suite, Sonar scan) green on the merged commit.
- The mobile app's Expo 58 patch releases (`expo` 58.1.1, `expo-notifications`, `@expo/metro-runtime`, `react` and
  `react-dom` 19.3.1), type-checked with the app's own tsconfig.
- `actions/upload-artifact` 4 → 7, proved by running the nightly backup workflow and downloading nothing: the run
  uploads its dump as before.

### Tests

Seven unit cases for the TOTP code against the RFC 4226 and RFC 6238 vectors, including that a code cannot be replayed
and that a code two steps away is refused. Ten integration cases for the security log and the sign-in: password-only
sign-in with no enrolment, a recorded failure, the challenge step, a wrong code, a replayed code, a recovery code used
once, recovery codes reissued (old list dead), the factor turned off again, and a real 429 landing in the log. Four
component cases: the alert banner on the panel, the counts and the enrolment offer, the QR and the key to type by hand,
and the login form moving to its code step.
