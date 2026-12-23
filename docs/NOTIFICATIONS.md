# Notifications inside the product (no external channel)

The clinic does not need WhatsApp, SMS or Telegram to hear about a booking. Every booking event also lands in a
notification inbox that the staff panel and the mobile app read, so the bell works with no messaging provider
configured at all.

Two rules shape the design:

- **One event source.** Notifications are written by the notification outbox dispatcher (`OutboxDispatcher`), the same
  path that sends patient messages. No booking code writes an inbox row directly, so there is no second event stream to
  keep in sync. A row's `event_key` is derived from the outbox event, so a replay cannot duplicate an item.
- **The clinic's own scope.** An item belongs to the clinic (organization) and the branch where it happened. A member
  tied to one branch sees that branch; a clinic-wide member (`branch_id` null on their membership) sees every branch.
- **Since they joined.** A member sees the items that arrived while they were on the team: the bell counts from
  their membership's `createdAt`, so someone added to the clinic today does not open it to the whole backlog as unread.

## What lands in the bell

| Type | When | What staff read |
| --- | --- | --- |
| `BOOKING_CREATED` | a patient books (web, app or reception) | «طلب حجز جديد» / «حجز جديد مؤكد» with the patient, the service and the time |
| `BOOKING_CANCELLED` | the patient or the clinic cancels | «حجز اتلغى» with the reference and the reason |
| `BOOKING_RESCHEDULED` | the appointment moves | «موعد الحجز اتغيّر» with the old time and the new one |
| `BOOKING_REMINDER` | the 24h reminder is queued | «تذكير بموعد قريب» |
| `MESSAGE_UNDELIVERED` | the patient message could not be sent (no channel, a provider error, or a patient not linked to Telegram) | «رسالة ما وصلتش للمريض»: the clinic knows to call the patient |

Expiry, check-in, completion and no-show do not create items: they are staff actions or housekeeping, and the booking
list already shows them. Nothing here carries a patient phone number in the notification text; the booking screen has it.

## API

All routes are under `/api/v1`, need a staff session (cookie + `X-CSRF-Token` for writes from a browser, or
`Authorization: Bearer <accessToken>` from the app), and return `Cache-Control: no-store`.

### `GET /staff/notifications`

Query: `organizationId` (optional, UUID), `branchId` (optional, narrows to one branch), `unreadOnly=true`,
`limit` (1–100, default 30), `before` (ISO timestamp of the oldest item you already have, for paging).

```json
{
  "unreadCount": 3,
  "items": [
    {
      "id": "5f0f7c2e-…",
      "type": "BOOKING_CREATED",
      "title": "طلب حجز جديد",
      "body": "محمد علي · كشف باطنة · ١٠ ديسمبر، ٥:٣٠ م · محتاج تأكيد من العيادة",
      "createdAt": "2026-12-08T02:15:00.000Z",
      "read": false,
      "bookingId": "0b1d…",
      "publicReference": "MTB-1234567890",
      "organizationId": "…",
      "branchId": "…",
      "data": {
        "bookingId": "0b1d…", "organizationId": "…", "branchId": "…",
        "publicReference": "MTB-1234567890", "patientName": "محمد علي",
        "status": "PENDING", "mode": "REQUEST", "serviceName": "كشف باطنة",
        "doctorName": null, "price": 150, "currency": "EGP",
        "when": "2026-12-10T15:30:00.000Z", "reason": null,
        "clinicName": "عيادة النور", "branchName": "الفرع الرئيسي",
        "eventType": "BOOKING_CREATED", "previousStartAt": null
      }
    }
  ],
  "nextBefore": "2026-12-07T19:02:11.000Z"
}
```

`title` and `body` are built by the API in Arabic, so the app and the web panel show the same words. `data` carries the
facts a client may need for its own layout or for a deep link. `nextBefore` is `null` when there is nothing older.

### `GET /staff/notifications/count`

`?organizationId=` optional. Answers `{ "unread": 3 }`. This is the one to poll: cheap, and it is all a badge needs.

### `POST /staff/notifications/:id/read`

Marks one item read for the signed-in member. Answers `{ "id": "…", "read": true, "unreadCount": 2 }`.
404 when the item is not visible to this member.

### `POST /staff/notifications/read-all`

Body `{ "organizationId": "…", "branchId": "…" }` (both optional; they narrow what is marked). Answers
`{ "marked": 12, "unreadCount": 0 }`.

## In the mobile app (built in 1.0.6)

The staff header carries the same bell: a badge with the unread count, one tap to the list, «تحديد الكل كمقروء», and one
tap on an item marks it read and opens the booking it is about.

- `apps/mobile/src/api.ts` has the four calls (`staffNotifications`, `staffNotificationCount`, `staffNotificationRead`,
  `staffNotificationsReadAll`) on the same bearer session as the rest of the staff screens, so a 401 refreshes once and
  retries. `apps/mobile/src/screens/NotificationsScreen.tsx` is the list, and the bell lives in `StaffScreen`.
- The badge asks `GET /staff/notifications/count` every 30 seconds while the app is in the foreground, and again the
  moment the app comes back to the front. The open list refreshes on the same cadence and on pull-down.
- The app has no clinic scope selector, so its bell is not narrowed by `organizationId`: it counts and lists everything
  the signed-in member can see, across every clinic and branch they belong to. The web panel follows its own scope.
- Opening an item switches to that item's clinic and branch, clears the status filter so a cancelled booking is still
  there, scrolls the card into view and outlines it. When the booking is not in what this member can see, the screen says
  so instead of looking like nothing happened.
- Push notifications stay as they are (`POST /devices`, `Expo` push, body without patient data). The bell is the durable
  list; push is the tap on the shoulder.

## In the web staff panel

The bell sits in the header of `/staff` with the unread count, the newest items, and «تحديد الكل كمقروء». Clicking an
item marks it read and opens the booking it is about: the panel switches to that clinic and branch, clears the status
filter, and highlights the card. The address bar becomes `/staff?booking=<id>&org=<orgId>&branch=<branchId>`, so a
reload or a pasted link opens the same booking.

## The patient's side

`GET`-free but secret: the patient page is `/manage-booking`, opened from the link the patient already receives
(`/manage-booking#r=<reference>&t=<manageToken>`; the token after `#` never reaches the server). `POST
/bookings/manage/lookup` returns the appointment, the service, the price and currency, the clinic and its phone, the
status, and `history`: one entry per change, oldest first.

```json
{
  "publicReference": "MTB-1234567890",
  "status": "CONFIRMED",
  "service": { "id": "…", "name": "كشف باطنة", "doctorName": null, "clinicName": "الفرع الرئيسي",
               "clinicPhone": "01004419520", "address": "شارع الجمهورية", "price": 150, "currency": "EGP" },
  "history": [
    { "kind": "created", "at": "2026-12-08T02:15:00.000Z", "previousStartAt": null, "note": null },
    { "kind": "rescheduled", "at": "2026-12-08T03:00:00.000Z", "previousStartAt": "2026-12-09T08:00:00.000Z", "note": null }
  ]
}
```

`kind` is one of `created`, `confirmed`, `rescheduled`, `cancelled`, `completed`, `no_show`, `expired`. The page never
shows the patient's name or phone, and never includes them in this response.
