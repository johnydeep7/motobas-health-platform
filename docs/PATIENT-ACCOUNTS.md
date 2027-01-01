# «حساب المريض»: one optional account, one record

> **The door changed on 23 December.** The patient now enters at «ملفك عند ميعاد» with one phone number, a trusted
> device, or one of three proofs — Google, an email code, a code from the clinic. See `docs/PATIENT-FILE.md`. This file
> still describes the record behind that door, and the rule it keeps.

A patient can book without an account, and always will be able to. This is the other thing: an account they open for
themselves, which reads every visit filed under their number, at every clinic.

## The rule the feature exists to keep

- **The patient reads every visit filed under their number**, at every clinic, with the doctor's note on each one.
- **A clinic reads only what it wrote.** No endpoint here hands one clinic another clinic's visit or note. The desk's
  two endpoints answer *is this number confirmed* and *confirm it*, and nothing else.
- **Nothing is readable until a clinic confirms the number.** Registering with somebody else's number produces an empty
  file, not theirs.
- **Booking without an account is untouched.** Nothing on the booking path changed.

## How a number gets confirmed

The desk, not a message. Opening an account costs nothing and needs no SMS gateway, which the free stack does not have.
Instead:

1. The patient opens the account at `/my-record` with their name, the number they book with, and a password.
2. The next time they are at a clinic, reception opens that visit on «شاشة اليوم» and presses **«تأكيد حساب المريض»**.
3. The server reads the number off **that booking** (never a typed one, so a typo cannot land on another person) and
   requires the booking to belong to the desk's own branch. Only then is the number marked confirmed.
4. From then on the patient's file shows every visit at every clinic. Owners and managers can take a confirmation back;
   the owner can do it from the panel too.

## Where it lives

| Piece | Path |
|---|---|
| Model | `PatientAccount` in `prisma/schema.prisma` (`patient_accounts`), one row per login and per number |
| Patient API | `apps/api/src/patient/patient.controller.ts` — `/api/v1/patient/*` |
| Desk API | `apps/api/src/patient/patient-clinic.controller.ts` — `/api/v1/organizations/:org/branches/:branch/patient-account` |
| Admin API | `apps/api/src/platform-admin/admin-manage.controller.ts` — `/platform-admin/manage/patient-accounts` |
| Patient page | `apps/web/app/my-record/page.tsx` |
| Desk screen | the confirm button on each row of `apps/web/app/_components/TodayPanel.tsx` |
| Admin panel | «حسابات المرضى» tab (`apps/web/app/admin/manage/tabs/PatientsTab.tsx`) |
| Switch | `PATIENT_ACCOUNT` in «المفاتيح والمساحات»; shipped **off** — the feature is his click, and until then the site is unchanged |

## What it does not do

- It does not hold the patient's medical file. That is «الملف الطبي» — the answers the patient writes about their own
  health — and it is its own feature with its own switch: `docs/PATIENT-MEDICAL-RECORD.md`.
- It does not merge identities. The record is the bookings already filed under the number; nothing is copied.
- It does not let a doctor at one clinic read another clinic's note. That stays a legal question (see the open decision
  on identity and consent), and this feature deliberately does not answer it.
- Password recovery is the desk's, because there is no SMS or email channel on the free stack. Reception issues a
  temporary password on the patient's own visit («كلمة مرور مؤقتة»), the patient must choose their own on the next
  sign-in, the old password stops working immediately and every open session ends. The owner can do the same from the
  panel. Both are audited; the temporary password is answered once and never stored.
- A temporary password is scoped to the clinic that issued it. Reception knows the password it handed over, so with it
  the record is that clinic's visits and nothing else — which is exactly what that clinic already sees. The
  cross-clinic file opens only when the patient chooses a password of their own, one nobody at a clinic has seen: that
  is the moment `patient_accounts.temp_password_issued_*` is cleared. A reset the owner does from the panel has no
  clinic behind it, so it opens nothing until the patient chooses their own password.
- Every reset is reported to the patient on their next sign-in — which clinic, and when — from the audit rows the
  owner's log keeps, and it is said once (`patient_accounts.resets_seen_at`).
- The doctor's note is written only when somebody may read it back: the visit log switch (`VISIT_LOG`), or this one.

## Tests

`apps/api/test/patient-account.integration.test.mjs` runs against real PostgreSQL in CI and proves: a closed switch
closes everything; an unconfirmed account reads nothing; one number is one account; only a clinic that served the
number can confirm it; a clinic cannot revoke another clinic's confirmation; a confirmed patient reads visits and notes
from every clinic and nothing from another number; a clinic's day screen names the account but never the other clinic's
visit; erasing a booking removes it from the record; closing the account leaves the visits; a temporary password
issued by one clinic reads that clinic's visits and cannot read another clinic's note until the patient chooses their
own password, with the reset reported to the patient once and kept in the owner's audit; and booking without an
account still works.
