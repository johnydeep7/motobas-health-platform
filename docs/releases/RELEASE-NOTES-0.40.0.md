# 0.40.0

## The clinic hears about a booking inside the product

Until now a new booking reached the clinic only if the panel happened to be open, or through a phone push that needs
the app installed. The staff panel now has a notification bell: an unread count in the header, the newest items, and one
click to the booking each item is about. No WhatsApp, SMS or Telegram account is involved, so the bell works with the
messaging channel switched off, which is the state the platform is in today.

- **One event source, not two.** Every item is written by the notification outbox dispatcher, the same path that sends
  patient messages. Booking code never writes an inbox row itself, and each item's key comes from the outbox event, so
  a replay or a retried job cannot duplicate it.
- **Five kinds of item:** a new booking («طلب حجز جديد» for a request, «حجز جديد مؤكد» for a direct booking), a
  cancellation with its reason, a reschedule with the old time and the new one, a reminder that is due, and «رسالة ما
  وصلتش للمريض» when the patient's message could not be delivered, so the clinic knows to call.
- **Scoped by membership.** A receptionist tied to one branch sees that branch only; a clinic-wide owner or manager sees
  every branch. The bell follows the clinic picked in the panel's scope selector.
- **Opening an item opens the booking.** The panel switches to the right clinic and branch, clears the status filter and
  highlights the card, and the address bar becomes `/staff?booking=<id>&org=<orgId>&branch=<branchId>`, so a reload or a
  link a colleague pasted opens the same booking.
- **The old transient counter is gone.** It only counted pending requests that arrived while the page was open, in a
  session that forgot them on reload. The bell counts what actually arrived and remembers it until it is read.

## The patient's booking page says what changed

`/manage-booking` (the link the patient already gets, with the reference and the secret after `#`) now shows:

- **the price** of the service, with the currency, or «يتحدد في العيادة» when the clinic has not set one;
- **every change**, oldest first: the request, the confirmation, a move (with the time it used to be), a cancellation
  with the reason, the visit completed. A moved booking is marked «اتغيّر الموعد» next to its status;
- **the reference and a «انسخ رابط المتابعة» button**, so the patient can come back to the same page later.

The lookup response carries `service.price`, `service.currency` and `history`; it still never includes the patient's
name or phone.

## For the mobile app

The API is documented in `docs/NOTIFICATIONS.md`: `GET /staff/notifications`, `GET /staff/notifications/count`,
`POST /staff/notifications/:id/read`, `POST /staff/notifications/read-all`. The Arabic title and body are built by the
API, so the app shows the same words as the web panel without a translation table, and every item carries
`bookingId`, `branchId` and `publicReference` for navigation. Nothing in the app was changed in this release.

## Verification

- API integration suite green file by file, including a new `notifications.integration.test.mjs` (7 tests): a booking
  reaching branch reception and the clinic-wide manager but not another branch, an outbox replay not duplicating an
  item, unread count / mark one / mark all, a cancellation and a reschedule landing with the old time, an undelivered
  message reported to the clinic, the session and clinic checks, and the patient page's price, reference and history.
- Web suite: 311 tests, including the bell's count, its items, marking read, «تحديد الكل كمقروء», the empty state, and
  the panel opening the booking from an item and from a pasted link.
- Typecheck and both production builds pass.
