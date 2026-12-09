# 0.41.0

## The bell reaches the phone

The clinic's notification inbox shipped on the web in 0.40.0. The app now has it too, on the same four endpoints and
the same Arabic words, so a receptionist who works from the phone does not need the browser open to know a patient
booked, cancelled or moved an appointment.

- **The badge in the staff header.** The unread count sits on the bell next to the staff chips. It asks
  `GET /staff/notifications/count` every 30 seconds while the app is in the foreground, and again the moment the app
  comes back to the front, which is when someone actually looks at the phone.
- **The list.** Every item the API writes: a new booking, a cancellation with its reason, a reschedule with the old time
  and the new one, a reminder that is due, and «رسالة ما وصلتش للمريض». Each row carries the API's own title and body,
  how long ago it happened, and the booking reference. Pull down to refresh, «الأقدم» to page further back.
- **One tap opens the booking.** Tapping an item marks it read and lands on the staff booking list with that item's
  clinic and branch selected, the status filter cleared (so a cancelled booking is still there), the card scrolled into
  view and outlined. If the booking is not in what this member can see, the screen says so instead of looking like
  nothing happened.
- **«تحديد الكل كمقروء»** clears the badge, and the badge follows the number the API returns rather than a local guess.
- **Scope.** The app has no clinic scope selector, so its bell is not narrowed by `organizationId`: it counts everything
  the signed-in member can see, across every clinic and branch they belong to. The web panel keeps following its own
  scope selector.

## Mobile

- `versionName` 1.0.6, `versionCode` 8.

## Verification

What was run, and what each thing proves.

- **The API path, end to end, against the live API.** A throwaway clinic was created through the platform-admin API, a
  service added, and an appointment booked through the public booking API. The notification outbox picked the booking
  up and wrote two items to that clinic's inbox: the new booking («طلب حجز جديد») and «رسالة ما وصلتش للمريض», because no
  messaging channel is configured. Read back with the app's own client code (`apps/mobile/src/api.ts`, compiled and
  imported in Node, the same module the APK ships): count 2, list 2 items carrying the right title, body, `bookingId`
  and reference, mark one read → unread 1, mark all read → unread 0, and the booking an item names is in the staff
  booking list the app opens, which is the deep link's target.
- **The screens, in a browser, from the same source.** `expo export --platform web` of the app, served behind a proxy
  to the live API and driven in headless Chrome with a real staff session: the staff header shows the bell with a red
  2, the list shows four items with their Arabic titles, bodies, ages and references, and tapping the newest unread
  item marks it read (badge 2 → 1) and lands on the staff booking list with the status filter cleared and that card
  outlined.
- **Not proven on an Android device.** The repo's emulator walkthrough (`quality/apk-verify`) needs a GitHub runner
  with a software-emulated device and takes about an hour; it was not run for this build. The bell's behaviour is
  proven through the live API and through the app's own screens in Chrome; the APK is built, but nobody has walked it
  on a phone yet.
- `tsc --noEmit` in `apps/mobile` passes.
