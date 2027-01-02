# «ملفك عند ميعاد»: the patient's door

The patient's file is the visits already filed under their phone number, at every clinic, with the doctor's note on each
one. Booking without any of this is untouched: nothing on the booking path reads this file.

This page is the door. `docs/PATIENT-ACCOUNTS.md` still describes the record itself and the rule it keeps (a clinic reads
only what it wrote; nothing is readable until a clinic has confirmed the number).

The file behind the door now has a second half: «الملف الطبي», the patient's own answers about their health — blood type,
allergies, long-term conditions and the rest of the owner's questions — with its own switch and its own permissions.
`docs/PATIENT-MEDICAL-RECORD.md` is that half, and it is the one to read before touching anything a doctor sees about a
patient.

## The shape, and why each part is shaped that way

| Step                                   | What happens                                                                    | Why                                                                                                                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One number, «كمّل»                      | `POST /patient/entry`                                                           | The number is the key the visits are already filed under. Nothing else is asked for.                                                                                       |
| A device that has been verified        | goes straight in                                                                | `patient_devices` holds a hashed token in an httpOnly cookie. A patient's own phone should not ask every time.                                                             |
| Any other device                       | **one** screen: «أكد بجوجل», «كود على الإيميل», «كود من العيادة»                | The same screen whether or not the number has a file. It never says «مفيش حساب بالرقم ده», because that would turn the page into a way to test which numbers are patients. |
| Every path that does not open the file | the same neutral sentence                                                       | One object in `patient-entry.service.ts` (`NEUTRAL`), returned by every such path, so no path can answer differently by accident.                                          |
| «كود من العيادة»                       | reception issues six digits (or a QR) for the booking in front of it            | The only path that opens a number for the first time. A clinic is the only place where a person who can see the patient confirms that the number is theirs.                |
| «أكد بجوجل» / «كود على الإيميل»        | work only for an address linked **from inside** the file                        | A Google account is an email address; it cannot prove a phone number. Letting it open a number would let anyone who knows a patient's number read their visits and notes.  |
| Inside the file                        | the patient links Google or an email, sees their devices, signs any of them out | From then on a new device gets in without a clinic, and a signed-out device asks again.                                                                                    |

## What the clinic sees

The desk's button is «كود للمريض» on «شاشة اليوم»: six digits, big enough to read out, and a QR that carries the number
and the code and nothing else. The screen names the patient and the time. **It never shows a note** — the code proves
identity, not treatment.

The number comes off the booking (`patient_phone_snapshot`), never off a field somebody typed, so a typo cannot land a
code on another person. Issuing the code also records the clinic's confirmation of the number.

## Codes

- Six digits, hashed with SHA-256 in `patient_codes`; the plain code exists only in the answer that created it.
- A clinic code lasts 15 minutes, an email code 10, and both die after five wrong guesses.
- One live code per booking: a second press replaces the first, so the screen never shows two answers.
- Per-IP and per-number throttles on every code endpoint (`common/rate-limit`).

## Devices

`patient_devices` keeps a hash of the token, a label the patient can recognise («كروم على أندرويد»), how it first got in,
when it was last used, and an expiry of 400 days. `GET /patient/devices` marks the device making the request; `DELETE
/patient/devices/:id` signs one out, and the next use of that device is treated as a new device.

## The two free pieces, and what happens without them

| Piece                                                          | Free tier                        | Without it                                                                    |
| -------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------- |
| Google Identity (`GOOGLE_CLIENT_ID`)                           | free, no card                    | the Google button is not drawn; the clinic code and the email code still work |
| Brevo SMTP (`BREVO_SMTP_USER`, `BREVO_SMTP_PASS`, `MAIL_FROM`) | 300 emails/day, permanently free | «كود على الإيميل» says so and sends nothing; the clinic code still works      |

Both are read from the environment, never from the repository. The values live in the vault and in the server's
environment. `nodemailer` is the transport (MIT); `qrcode` was already a web dependency.

### The email code is parked until there is a domain

The email path ships **off** on purpose, and it stays off until the platform has a domain of its own. Sending a patient
code from a personal Gmail address would cost more trust than the fallback buys, and the fallback is only needed by
someone with no Google account — who is going to the clinic anyway, and the clinic code opens them. Nothing else waits
on it: Google sign-in and the clinic code cover every path.

What is already built and waiting: `PatientMailerService` (nodemailer over SMTP), `POST /patient/verify/email/start` and
`/patient/verify/email/confirm`, the address a patient links from inside the file, and the «كود على الإيميل» button,
which hides itself when the keys are absent (`emailEnabled` in `GET /patient/status`). A Brevo account exists on the free
tier (300 a day, no card, organization «Miaad»); creating its SMTP key needs a phone confirmation, and the sending
address needs a verified sender. To turn the path on: verify a domain in Brevo, add the sender on it, set
`BREVO_SMTP_USER`, `BREVO_SMTP_PASS` and `MAIL_FROM` (`ميعاد <no-reply@that-domain>`) in the service environment, and
redeploy. No code change.

## Switch

`PATIENT_ACCOUNT` in «المفاتيح والمساحات» closes every endpoint here (404) and the page says the file is closed. It ships
**off**: the owner turns it on when he has seen it work on the live site.

## Tests

- `apps/api/test/patient-entry.integration.test.mjs` — the switch; the neutral answer; the clinic code opening a number,
  once, expiring, and dying after five wrong guesses; the desk's ownership of the code; a signed-out device asking again;
  Google opening nothing until linked; booking without an account.
- `apps/web/test/routes/my-record.test.tsx` — one number and nothing else; the three-way screen; a clinic code opening
  the file; an unconfirmed number staying empty; visits and the note; devices and sign-out; a linked email.
