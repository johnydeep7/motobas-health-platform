# 0.42.0

## A booking costs a script something, and a patient nothing

The booking form could be filled from a script: the only limits were per phone number, the phone code is off while
there is no messaging channel, and nothing tied a booking to a person. A loop could hold every open slot in a clinic
for weeks and leave the panel full of junk. This release closes that without asking a patient to do anything, without
a new account and without a paid service.

- **A silent challenge on the booking page.** The page asks the API for a challenge (`GET /bookings/challenge`) as
  soon as it opens, hashes it until the digest has enough leading zero bits, and sends the answer with the booking. It
  happens while the patient types their name and phone number, it takes a fraction of a second, and nothing is shown.
  The challenge is signed, valid for two minutes and single use, so one answer cannot be replayed.
- **Three ceilings instead of one.** A booking that answers the challenge gets the widest one (30 per address per 15
  minutes). A request shaped like the patient app gets 15. Anything else, including a browser that could not answer,
  gets 8. Per phone number nothing changed: 5 active bookings and 5 per hour.
- **One service, one hour.** Whatever address or phone number a caller uses, a branch service accepts 30 created
  bookings an hour. It counts bookings that were actually created, never attempts, so it cannot be used to lock real
  patients out of a clinic.
- **The app keeps working untouched.** A request that sends `X-Client-Type: mobile`, `X-Motobas-Client: app` or a
  React Native/okhttp User-Agent is treated as the app, which is how the APKs already installed keep booking without a
  challenge. `docs/MOBILE-CLIENT.md` says which marker wins and what the app should send once it adopts the challenge.
- **Nothing a patient can fail.** A missing, wrong or expired challenge answer is not an error. The booking is accepted
  on the tighter limits, so an old phone, a blocked script or a slow connection never turns into "we could not book
  you".
- **What the clinic and the admin can see.** Every public booking records which of the three kinds created it
  (`clientTier`) in the booking audit entry, so a run of unproven bookings is visible after the fact.

## Also

- The rate-limit store is now one per process (`getRateStore`), so the request middleware and the booking guard count
  into the same buckets instead of two copies of the same map.
- The visitor address used for rate limits moved into `common/client-ip.ts`, unchanged in behaviour, because two
  places need it now.

## Verification

- `apps/api/test/abuse.integration.test.mjs` (6 tests): a loop of 9 unanswered bookings from one address gets 8 created
  and then 429 with `Retry-After` and an Arabic message; the same address then books again by answering the challenge,
  and the audit entry says `VERIFIED`; presenting that same answer again is refused; an unsolved and a forged challenge
  still book (on the tighter limits) rather than erroring; an okhttp User-Agent and an `X-Client-Type: mobile` request
  book with no challenge; a sixth created booking on a service capped at five is refused even with a fresh challenge
  and a different address, and the database still holds exactly five; an expired challenge verifies as expired.
- `apps/web/test/unit/booking-challenge.test.ts` (6 tests): the page's answer satisfies the API's rule, and the page
  sends nothing when the challenge cannot be fetched, when the request throws, when the browser has no Web Crypto, or
  when the time budget runs out.
- `apps/web/test/routes/book-submit.test.tsx` (+2 tests): a real form submit carries `X-Motobas-Challenge` and a
  numeric `X-Motobas-Solution`; when the challenge endpoint fails, the submit carries neither and the booking still
  completes.
- The existing API booking and hardening suites (22 tests) and the web suite (320 tests) still pass, and both apps
  typecheck and build.
