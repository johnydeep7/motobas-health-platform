# «الإلغاء قبل الميعاد»: the patient's own cancel window

A patient can cancel or move their own booking from the site until a number of hours before the appointment. After that
the door closes and they call the clinic. The clinic can always cancel.

## What the rule is

| | |
|---|---|
| Default window | 2 hours before the appointment, for a clinic that never chose one |
| Where the clinic's value lives | `organizations.cancel_cutoff_hours` (integer, null = default) |
| Where the owner changes it | `/admin/manage` → «المنشآت» → the clinic's card → «الإلغاء قبل الميعاد» |
| Range | 0–168 hours; an empty field is the default, not a number that only looks like a choice |
| Who it applies to | The patient's own cancel and the patient's own reschedule, from `/manage-booking` |
| Who it never applies to | The clinic (reception/owner from «شاشة اليوم»), the platform admin, the payment-expiry sweeper |

## Where it is enforced

- **The server is the rule.** `apps/api/src/common/cancel-window.ts` is the one place the window is read;
  `BookingService.assertBeforeCutoff` refuses a late patient cancel or move with HTTP 409, code `TOO_LATE_TO_CHANGE`, the
  hours, the clinic's phone and an Arabic sentence. The screen cannot be the rule: the same endpoint is what the app and
  the page both call.
- **The page says it first.** `GET /bookings/manage/lookup` carries `cancellation: { cutoffHours, closesAt, canCancel,
  reasonAr }`, so `/manage-booking` shows the reason and hides the buttons instead of letting the patient press into a
  refusal. The refusal is still what protects the rule.
- **A request is not an appointment.** A booking the clinic has not confirmed yet (`PENDING`) can always be withdrawn
  inside the window: nothing is confirmed, and the time it was holding goes back to the clinic.
- **The clinic's own cancel is untouched.** `cancelForStaff` never calls the window, so reception can cancel a booking
  five minutes before the visit. The admin's cancel is the clinic's own cancel.

## Why it is not an environment variable any more

The window used to be `CHANGE_CUTOFF_HOURS` for the whole platform. The owner's rule is that a clinic's policy is the
clinic's, changed from the panel without a deploy, so the column is the truth and the environment variable is only the
deployment's fallback for a clinic that never chose. `CHANGE_CUTOFF_HOURS` still works; it is read when the clinic's
column is null.

## Tests

- `apps/api/test/cancel-window.integration.test.mjs` — the default refuses a one-hour cancel in Arabic with the clinic's
  number and leaves the booking confirmed; a five-hour cancel goes through; a clinic set to six hours refuses the same
  two-hour cancel and says «٦ ساعات»; clearing it returns the clinic to two; the other clinic does not move; the clinic's
  own cancel works one hour before the visit; a pending request can always be withdrawn; the value is validated, audited
  and refused to anyone who is not the admin.
- `apps/api/test/cancel-window.unit.test.mjs` — the hours in Arabic, the cap, and a blank deployment value not becoming a
  zero-hour window.
- `apps/web/test/routes/manage-booking-actions.test.tsx` — the page shows the server's Arabic reason, and closes both
  buttons when the window has passed.
