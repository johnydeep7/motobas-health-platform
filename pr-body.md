## What this adds

An optional patient account. The patient opens it themselves with a name, the number they book with, and a password; it
reads every visit filed under that number, at every clinic — the whole record the owner asked for («ينفع يشوف سجله
العلاجي كله برده لو كشف عند حد تاني»).

The boundary the owner set, kept exactly:

- **The patient reads every visit of their own**, at every clinic, with the doctor's note on each one.
- **A clinic reads only what it wrote.** No endpoint here hands one clinic another clinic's visit or note.
- **Nothing is readable until a clinic confirms the number.** Registering with somebody else's number yields an empty
  file, not theirs.
- **Booking without an account is untouched.** Nothing on the booking path changed.

## How a number is confirmed without an SMS gateway

The desk, not a message — the free stack has no paid SMS/OTP channel, and this was the owner's own conclusion.

1. The patient opens the account at `/my-record`.
2. At the clinic, reception opens that visit on «شاشة اليوم» and presses «تأكيد حساب المريض».
3. The server reads the number off **that booking** (never a typed one, so a typo cannot land on another person) and
   requires the booking to belong to the desk's own branch.
4. Owners/managers can revoke a confirmation their clinic gave; the owner can also do it from the panel.

## What changed

**Data** — `PatientAccount` (`patient_accounts`): one row per login and per number, carrying the notice the person
agreed to (version + text + time) and who confirmed the number, at which branch, when. Append-only migration; the switch
row ships on because the feature is safe by construction and the owner can turn it off without a deploy.

**API**
- `/api/v1/patient`: `status`, `register`, `login`, `me`, `record`, `DELETE account`. Register signs the person in with
  the same session cookies the staff login uses; a staff account is refused at this door and its session revoked.
- `/api/v1/organizations/:org/branches/:branch/patient-account`: the desk's `GET` lookup, `POST verify`
  (OWNER/MANAGER/RECEPTION), `DELETE verify` (OWNER/MANAGER).
- `/platform-admin/manage/patient-accounts`: list/search (phone masked to its last three digits), confirm, revoke,
  delete — every mutation audited. The panel reads no visit and no note.
- The day report carries `account: { exists, verified }` per booking, so the desk sees the one action it can take.
- A doctor's note is now allowed when **either** the visit log or this feature can read it back; before, it needed
  `VISIT_LOG`, which is off, so no note could be written at all.
- Rate limits and the CSRF exemption for the two password-carrying endpoints, matching the staff login.

**Web**
- `/my-record`: the patient's page — register/sign-in, the unconfirmed state explained instead of an empty list, then
  visits grouped by clinic with status, price and the doctor's note. Logout and account deletion. `noindex` and
  disallowed in `robots.ts`.
- «تأكيد حساب المريض» on each day-screen row; «حساب موثّق» once confirmed.
- Admin «حسابات المرضى» tab.
- A link from the booking-tracking page, and «ملفي» added to the header's items **off by default**, so the header stays
  exactly as it is until the owner turns it on in «التواصل والناف بار».

## What is unproven / open

- No password recovery: there is no SMS or email channel on the free stack. A forgotten password means asking the
  clinic to reach the owner. A panel reset is the obvious next step.
- The mobile app has no patient-account screen yet; the API is ready and it needs an app build.
- Notes visible to the patient are their own doctors' notes on their own visits. Sharing one clinic's notes with a
  doctor at another clinic is still the lawyer's call, and this PR does not touch it.

## Tests

`apps/api/test/patient-account.integration.test.mjs` (real PostgreSQL in CI): closed switch closes everything; an
unconfirmed account reads nothing; one number is one account; only a clinic that served the number can confirm it; a
clinic cannot revoke another's confirmation; a confirmed patient reads visits and notes from every clinic and nothing
from another number; the day screen names the account and never the other clinic's visit; erasing a booking removes it
from the record; closing the account leaves the visits; booking without an account still works.
