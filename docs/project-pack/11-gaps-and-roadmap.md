# Known gaps, and the honest roadmap

Nothing here is softened. Each line says what is missing, what it costs, and how it is known. Where the answer is
"nobody has proven this", it says that too.

## What does not work yet

**Phone verification (OTP) is switched off.** `OTP_REQUIRED=false` in `render.yaml` and the live API answers
`/api/v1/bookings/otp/config` with `{"required":false}`. A booking needs no code today. This was a deliberate
temporary decision so the product could be tested without paying for a message channel. Turning it on is not a
flag flip: production has `MESSAGING_PROVIDER=console`, so with `OTP_REQUIRED=true` every code request would
answer 503 and nobody could book. A real channel has to exist and be proven first. **This must be resolved before
the platform is opened to the public.**

**There is no patient messaging channel.** No SMS, no WhatsApp, no push to a patient's phone through a paid
service. What exists: an in-app bell for clinic staff, Expo push for staff devices, and browser Web Push for a
patient who opts in on the site. The Telegram bot path is built and only ever tested against a stub server, never
against a real bot. The consequence is that a patient is reminded only if they keep the site open once and accept
browser reminders, and nothing reaches a patient who books from a phone that never installed anything.

**Online payment is off.** `PAYMENT_PROVIDER` is not set in production, so the payment mode is `none` and every
booking is cash at the clinic. The Paymob integration and the per-clinic encrypted credential storage exist in
the code; using them needs a merchant account and the credential key. The mock provider is refused in production
by design.

**The platform's own pricing does not exist.** No offer carries a price today: the live home payload returns zero
offers, so the offers section does not render at all, which is the intended behaviour rather than a bug. There is
also no price for the service itself, because the platform does not charge anyone yet. The rule that matters when
prices do arrive: an offer shows a price line only when both prices exist, and no price is ever seeded with an
invented number.

**Legal review is outstanding.** The privacy policy, the consent notice and the medical disclaimer are written but
have not been reviewed by a lawyer. Health data is sensitive under Egyptian law 151/2020. The app carries a
medical disclaimer and the emergency number 123, and `/delete-account` describes honestly what deletion does and
does not do. None of that substitutes for the review.

**No ads, no paid placements, and a facility's own edit still publishes directly.** The feature switches on
2026-12-13: `FACILITY_CARD` on, `FACILITY_CARD_PHOTO` on, `SPECIALTY_BROWSE` on, `HOURLY_REPORTS` on;
2026-12-24: `VISIT_BIRTH_FACTS` and `VISIT_DIAGNOSIS_TAG` added and left **off**: a birth date, a sex or a diagnosis tag on a real patient waits for the consent, retention and legal review (law 151/2020). The columns, the `diagnosis_tags` table and the endpoints exist; the server writes nothing while the switches are closed, except on a visit whose phone is listed in `TEST_PATIENT_PHONES`;
`ADS_SEARCH_TOP`, `ADS_HOME_BANNER`, `FEATURED_PLACEMENT` and `FACILITY_REVIEW` off. So there are no ads and no
featured placements in the product today, and a facility that edits its own profile goes live the moment it saves.
Each of those is built behind its switch.

**Patient reviews are live.** A patient rates a completed visit from the booking's public reference and manage
token, the doctor replies from the staff panel or the app, and the platform admin's «تقييمات المرضى» tab lists
every review with the one action it holds: taking one down, with the reason kept and the audit log written.

**A backup restore has been proven once, not continuously.** `restore-verify.yml` exists and works, but it is
manual only. GitHub shows three runs on 2026-12-11: two failures and one success at 20:24 UTC. So one restore was
verified by hand that day, and nothing has verified the backups taken since. The nightly backups themselves run
three times a day and have been succeeding (29 runs, the latest 2026-12-17 20:37 UTC). The gap is the verification
cadence, not the backup.

**The directory is wide but shallow.** 159 places across 27 villages, confirmed on the owner's word rather than by
calling each one; many have no published phone number. Only 4 branches are bookable. For
most places the page stops at contact details, hours and a map link. That is the honest state of the directory,
and the place pages say so.

**The app is behind the web in places, and is tested on emulators.** The APK is version 1.0.10 (build 12). Recent web work
(facility catalogue and offers, some staff screens) has been verified on the web; the app has not been re-checked
on a real phone recently. CI runs the app flows on emulated devices, including a 21-device matrix, and those flows
are the flakiest checks in the pipeline.

**CI is green on `main`.** All ten checks pass on the current head commit, `SonarCloud Code Analysis` included,
after the security rating on new code was brought back to A. It was red for a stretch before that, so if it turns
red again it is worth reading rather than dismissing.

**The warm window is on.** GitHub reports `.github/workflows/warm-window.yml` as active and its scheduled runs
succeed (27 runs, the latest on 2026-12-18), so the free instance is kept awake during the busy hours. Visitors
outside those hours still pay a cold start of about a minute.

**Deferred by decision, not by accident:** no custom domain (the site runs on the free Render subdomain), no
Google Play listing (no commercial registry; the PWA and the direct APK are the substitute), and no paid hosting
tier (the owner declined the paid upgrade and the free plan is accepted as a testing platform, not a production
one).

## What has never been exercised for real

- A payment through Paymob with a real merchant account.
- A real Telegram bot delivering a message to a real phone.
- Phone verification (OTP) with any provider, in production.
- A backup restore of a backup taken after 2026-12-11.
- The app on a real device since the last round of changes.
- Long-duration load on the free instance. The staged run measured roughly 22 requests per second served
  regardless of load, with the same clinic answering in about 0.2 s at 5 clients and 1.4 s at 48, but that was a
  staged test, not a day of traffic.
- The clinic self-registration path with a real clinic, end to end, including the owner's approval and the first
  real booking.

## The order the owner agreed for what comes next

1. **A first real clinic.** The platform has no real clinic using it yet. Everything else waits on that: reviews,
   reminders and reports are only meaningful with real bookings. What is needed from the owner is the clinic's
   details (name, address, speciality, phone) and a decision to onboard it.
2. **Verify the directory.** Call the places, confirm what is listed, fill the 59 missing phone numbers, and link
   the ones that want bookings to a bookable branch.
3. **A patient messaging channel, then OTP back on.** In that order, because OTP needs the channel.
4. **Reviews after real bookings.** `FACILITY_REVIEW` stays off until there are bookings to review.
5. **Online payment and symptom search last.** Payment needs a merchant account; symptom search is the only
   feature on the list that is not a precondition for anything.

Also outstanding, smaller: a legal review of the privacy and consent text; a decision on the custom domain; a
decision on whether to widen the awake window (which costs instance hours); and the app re-checked on a real
phone after the next build.

## What the pack itself does not cover

- It does not describe the product's visual design in detail. That is `ux/UX-UI-Spec-v1.md` and the running site.
- It does not replace the release notes in `docs/releases/`, which record what each version changed and what was
  verified at the time.
- It does not contain the code. Give it to an AI together with the repository, as `PROJECT-PACK.md` says.
