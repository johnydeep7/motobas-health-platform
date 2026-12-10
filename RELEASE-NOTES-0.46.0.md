# 0.46.0

## The day at a glance, and a reminder the platform does not have to pay for

Two things a clinic desk does all day were still missing: seeing today without reading a list of everything, and
getting the patient to turn up. Both are now in the product, and neither costs anything to run.

### «شاشة اليوم» is where reception lands

Opening the staff panel used to drop a receptionist on every booking the branch ever had. It now opens on the day
itself: a strip of seven days, the next patient on a card of their own, and the rest of the day below it. Each row
carries the four things the desk actually does, one tap each: «وصل» (the patient is here), «لم يحضر», «اتصل», and
«تذكير» which opens WhatsApp on the clinic's own phone with the reminder already written.

Nothing new is stored for it. The day comes from the endpoint the reports already used, and every action is a booking
action that existed, plus one: `POST …/:bookingId/check-in`, which moves CONFIRMED to CHECKED_IN through the same
state machine as everything else and is idempotent, so a second press is not an error. The full list is still one tab
away («كل الحجوزات»), and every other screen keeps its tab.

### Patient reminders with no message provider at all

The reminder pipeline could already queue a reminder, but with no WhatsApp or SMS account it had nowhere to send it.
A patient can now turn reminders on from their own booking page, and the reminders arrive on the browser they booked
from: one in the evening before the visit, one about an hour before it. This is Web Push — the browser's own push
service, the API's own VAPID key pair — so there is no provider, no per-message cost, no quota and nothing new to
sign up for.

- `GET /public/patient-reminders/config` hands the browser the server's public key, and says `enabled: false` when the
  server has no key pair, in which case the site does not offer the button at all.
- `POST /public/patient-reminders/subscribe` needs the booking's management token (the same secret the manage page
  asks for), so no account and no phone check is invented for this. Ten browsers per booking at most.
- `POST /public/patient-reminders/unsubscribe` forgets a browser, and the service worker drops a subscription the push
  service reports as gone (404/410) instead of retrying it for ever.
- A cadence job, not a clock time, because the free host sleeps: every ten minutes it asks which confirmed bookings
  are inside a reminder window right now. Nothing is sent outside 07:00–22:00 Cairo, and a window that was missed
  while the server slept is skipped rather than sent late. Two nullable instants on the subscription record the
  appointment each reminder was sent for, so a rescheduled visit is reminded again and the same visit never twice.
- The booking page and the manage page also get «الاتجاهات على الخريطة»: a maps search built from the clinic's own
  address, with no key and no coordinates required.

The service worker only gained the two listeners that display a reminder and open the booking on a tap; it still never
caches an API response and never caches an HTML page.

### Tests

Seven unit cases for the reminder windows (evening, the last stretch, quiet hours, past and far-away appointments, the
clinic's clock rather than the server's). Eight integration cases: the config, a subscription refused without the
management token, a non-https endpoint refused, subscribing twice staying one row, unsubscribing, the clean skips (no
browser, cancelled booking, already reminded), «وصل» including the second press and the refusal on a pending request,
and another clinic being unable to check the booking in. Thirteen web cases: the day screen (count, next patient,
arrival, no-show behind a confirmation, the call and WhatsApp links, the empty day, switching days) and the reminder
offer (hidden in a browser without push, hidden when the server has no keys, turning on and off, a browser that said
no, and no offer before there is an appointment time).
