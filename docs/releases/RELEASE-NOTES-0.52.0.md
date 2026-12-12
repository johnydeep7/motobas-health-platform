# 0.52.0

## A booking reaches the owner's phone the moment it is made

The platform already had free Web Push: the browser subscribes to the push service it owns, the API signs each
message with its VAPID key pair, and nothing is paid for. It was only used for patient reminders. Now the same path
carries a booking alert to the owner's own devices.

### What it adds

- `PlatformAdminPushSubscription`: one row per browser an administrator turned the alerts on in, kept beside the
  account it belongs to and removed with it. It records the last attempt and the push service's answer, so the panel
  can say whether the phone really rang.
- `GET /platform-admin/push`, `POST /platform-admin/push/subscribe`, `POST /platform-admin/push/unsubscribe` and
  `POST /platform-admin/push/test`, all behind the administrator session. A device is only ever registered by the
  account it belongs to.
- The alert carries three things: the clinic, the appointment on the Cairo clock, and the patient's first name. No
  phone number, no reference, no reason for the visit. A request booking says the time is the one the patient asked
  for instead of presenting a preference as a confirmed appointment.
- `BookingService.create` hands the new booking's id to the alert service and returns. The alert is scheduled, never
  awaited, and every failure ends in a log line and a row recording it. A booking cannot fail, roll back or slow down
  because a push endpoint is broken.
- «تنبيهات الحجز على جهازك» in the control panel's account tab: turn the alerts on for this browser, send a sample,
  see how many devices are registered and what the last attempt did.

### Tests

The API suite proves the panel reads the server key, registers one row per browser and forgets it again; that a
non-https endpoint is refused; that a booking is created, confirmed and answered while the registered endpoint is a
closed port, with the attempt and the failure recorded on the row afterwards; that the sample alert reports the
failure instead of claiming it was sent; that another administrator's device cannot be removed; and that the routes
refuse an anonymous caller. A unit case pins the words, the Cairo clock and the fact that only the first name travels.
Three web cases cover the panel's states, and the existing admin panel render tests still pass with the new section.

## The platform-wide hourly report sits with the traffic numbers

The hourly report already existed at both levels behind `HOURLY_REPORTS`, and the owner's panel only showed it in the
older review screen. The control panel's «الزيارات» tab now draws the same report, platform-wide, next to the 30-day
funnel: the same component, the same service and the same grouping as a facility's own screen, so the two levels
cannot disagree. Zero hours stay visible as zero, cancellations are still counted as bookings and excluded from the
hours that still hold their time, and the window stays 7 or 30 days.
