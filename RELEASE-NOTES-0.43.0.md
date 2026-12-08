# 0.43.0

## The owner can see and handle every booking himself

`/admin/manage` covered clinics, branches, services, doctors, specialties, the directory, villages, users, payments and
visits, but not bookings. A single wrong appointment could only be cancelled from the clinic's own panel, and that
panel asked for a confirmation through a browser dialog. This release gives the admin the bookings section, without
touching what a patient or a clinic sees.

- **Every booking in one list.** `GET /platform-admin/manage/bookings` returns the newest bookings across all clinics
  with the clinic, branch, service, doctor, patient name and phone, the appointment time, the status, the source and
  the last payment. One page is 50 by default and up to 200.
- **Search and filters.** One text box matches the reference, the patient's name, the patient's phone, the service,
  the doctor, the branch and the clinic. It can be narrowed by status, by clinic, and by a from/to date range, where a
  plain date is a Cairo day, so "to 09/12" includes the whole of the ninth.
- **Cancel, and the time really comes back.** `POST /platform-admin/manage/bookings/:id/cancel` runs the same
  cancellation the clinic panel runs: the slot's booked count drops, the payment is settled the same way, the patient
  timeline records it, and the audit entry says `ADMIN` with the administrator's id instead of a staff user. A reason
  of five characters or more is required, like every other guarded admin action.
- **Delete, with two guards that protect real patients.** `DELETE /platform-admin/manage/bookings/:id` needs a reason
  and the booking's own reference typed to confirm. A booking that still holds a time (PENDING, CONFIRMED, CHECKED_IN)
  is refused, so it has to be cancelled first and the time genuinely comes back rather than disappearing with the row.
  A booking with a paid or refund-due payment is refused too, so a money record is never deleted along with it. The
  audit entry keeps the reference, the patient's name and phone, the clinic, the service, the time it had and its
  status, so the deletion is readable afterwards.
- **Reading is audited.** Every list request writes `BOOKINGS_ADMIN_VIEWED` with the filters and a count, never a name
  or a phone number, the same rule the day report already follows.
- **Nothing else moved.** The public booking page, the booking API and the clinic panel behave exactly as before; the
  new routes live under the platform admin's own guard.

Tests: five new integration tests against a real PostgreSQL cover the auth check, search by reference, phone and
clinic, cancel and the slot coming back for another patient, both delete guards, the typed confirmation, the audit
entries, and the status and date filters. Two new web tests cover the panel tab: finding a booking, cancelling it, and
deleting one after typing its reference.
