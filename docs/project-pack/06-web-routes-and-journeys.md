# Web routes, and the four real journeys

The site is one Next.js App Router app in `apps/web`. Public pages are server-rendered so Google can index them
and so a phone on a slow connection gets text before JavaScript. The staff and admin screens are client
components: they are behind a login, they are never indexed, and they need to react to a click.

`apps/web/app/robots.ts` disallows `/admin`, `/staff`, `/provider`, `/manage-booking`, `/book`, `/api` and
`/healthz`. `apps/web/app/sitemap.ts` lists the public pages. A page that should not be indexed also sets
`robots: { index: false }` in its metadata, so a page that is linked from somewhere still does not get indexed.

## Routes

| Route | Rendered | What it is |
|---|---|---|
| `/` | server | The home page. Everything on it comes from `GET /public/homepage`: the owner's headline, subline and search placeholder, the three quick words, the sections in the order he arranged, the counted figures, the places open now, the running offers, the questions. It renders even when the settings row is missing, from the defaults in code. |
| `/search?q=&villageId=&category=` | server, with a client search box | Results for a query: bookable places first with their next free slot, then directory places. Reads `/directory/listings`, `/directory/places` and `/directory/today-slots`. |
| `/directory` | server | The first page of the directory: places grouped and filtered by speciality, kind and village. |
| `/directory/page/[n]` | server | The next pages of the directory. A value that is not a page number is a 404-shaped empty state, not an error. |
| `/directory/place/[id]` | server | One directory place: address, phone, WhatsApp, directions, published hours, claim button, and a booking call to action when the place has a bookable branch. |
| `/directory/place?id=…` | server | The old share link. Kept working; its canonical link is the clean path above. |
| `/directory/village/[name]` | server | One village's places. Only rendered when the directory is enabled and the village has content. |
| `/clinic/[id]` | server | One bookable branch's page, type-specific: a clinic shows services and booking, a pharmacy shows products with prices, a lab shows tests, a complex shows departments. Up to 8 photos, offers, hours, map link. |
| `/clinic?id=…` | server | The old share link for the same page. |
| `/provider?id=<serviceId>` | client | One service's details: duration, price, preparation notes, the place's hours, the next slot, and the booking button. Linked from search results and place pages; kept out of search engines. |
| `/book?service=<serviceId>&mode=DIRECT\|REQUEST` | client | The booking form: pick a day and a slot, enter name and phone, accept the consent notice, submit. On success it shows the reference and the manage token, and offers the calendar file and the browser reminder. |
| `/manage-booking` | client | The patient's tracking screen: look up a booking by reference and manage token, see the status and the queue position, reschedule or cancel until the cutoff, erase the booking, turn on browser reminders, add the appointment to a calendar. |
| `/register-clinic` | client | The facility sign-up form: type, name, address, village, phone, owner contact. Creates a PENDING organization; nothing is published until the owner approves. |
| `/staff` | client, no index | Staff sign-in and the day screen: today's bookings, arrivals, check-in, complete, no-show, the bell, phone booking, reports, services, hours, the facility page, payments. |
| `/staff/me` | client, no index | The doctor's own screen: profile, bio, default appointment length, hours per service, slot generation. |
| `/staff/team` | client, no index | The team: owner and manager add, invite, change role or deactivate staff. |
| `/admin` | client, no index | The platform owner's dashboard: numbers, charts, review queues, audit log. |
| `/admin/manage` | client, no index | The control panel, in tabs: appearance, home texts, visibility, SEO, reports, plans, platform rules, waitlist, texts, legal pages, stages and switches, home page, featured, organizations and branches, facility pages, branch items, services, doctors, specialities, diagnosis tags, specialty forms, directory places, page claims, facility edit requests, villages and districts, bookings, lab queue, booking WhatsApp code, direct WhatsApp, patient follow-ups, reviews, inbox, users, patient accounts, payments, security. |
| `/about`, `/contact`, `/partner`, `/trust` | server | About Mutubas, the contact form, the partnership form, and the trust page (verification and reviews). The two forms post to `/public/contact` and `/public/partner`. |
| `/privacy`, `/terms` | server | The privacy policy and the terms. The privacy text is still awaiting legal review. |
| `/delete-account` | server | The data-deletion page a store reviewer looks for: reachable without the app, naming the product, with the three routes that exist (in the app, here with the booking's own code, or by email) and what stays. |
| `/healthz` | route handler | Answers 200 only when the API behind the site can reach the database. This is the Render health check path. |

Layouts: `app/layout.tsx` (Arabic RTL shell, fonts, theme), `app/book/layout.tsx`, `app/manage-booking/layout.tsx`,
`app/staff/layout.tsx` and `app/admin/layout.tsx` (the last two set `robots: noindex, nofollow`).

## Journey 1: a patient books an appointment

1. The patient lands on `/` or `/search`. The page is server-rendered; the search box is live from the first
   letter.
2. A result card carries the place, its speciality, whether it is open now, and its next free slot. The card's
   button is «احجز» for a DIRECT service or «اطلب حجز» for a REQUEST service.
3. The card links to `/book?service=<id>&mode=…`. The booking page asks `GET /directory/services/:id/slots` for
   the next ten Cairo days and shows the free times of the chosen day.
4. The patient fills name and phone, reads the consent notice from `GET /bookings/consent`, and submits. The
   page first answers the silent challenge from `GET /bookings/challenge`, then calls `POST /bookings`.
5. The API allocates capacity inside one transaction (`UPDATE availability_slots SET booked_count = booked_count + 1
   WHERE id = … AND booked_count < capacity`), writes the booking, its event, its consent record and the
   notification outbox row, and returns the public reference, the manage token and the confirmed slot. A
   repeated submit with the same idempotency key returns the same booking, not a second one.
6. The page shows the reference and the token, and stores the pair in the browser so
   `/manage-booking` can open it later. The clinic's bell and the staff push fire from the outbox, not from the
   request.
7. The patient returns to `/manage-booking` to see the status, their position in the day's queue, and to
   reschedule (`POST /bookings/manage/reschedule`), cancel (`/cancel`) or erase (`/erase`). Rescheduling and
   cancelling stop `CHANGE_CUTOFF_HOURS` (default 2) before the visit.
8. Optionally the patient turns on browser reminders, which stores a Web Push subscription against the booking
   (`POST /public/patient-reminders/subscribe`). The API sends an evening-before and a one-hour-before reminder
   while it is awake.

## Journey 2: staff check a patient in

1. A staff member signs in at `/staff` (`POST /auth/login`), which sets the session cookie and the CSRF token.
2. The day screen reads `GET /bookings/organizations/:orgId/branches/:branchId/day`: the queue in time order,
   with each patient's status.
3. The receptionist marks an arrival (`…/:bookingId/check-in`), the doctor completes the visit (`/complete`), or
   the desk records that the patient did not come (`/no-show`). Every change goes through the state machine, so
   a completed booking cannot be reopened.
4. The bell (`GET /staff/notifications`) shows a new booking, a cancellation, a reschedule or a failed reminder.
   The same list is what the app's bell shows, limited by the staff member's memberships.
5. At the desk, a patient with no phone can be booked by the receptionist
   (`POST …/phone-booking`), which writes the same kind of booking with `source = RECEPTION`.

## Journey 3: a clinic registers, and the owner approves it

1. The facility fills `/register-clinic`. `POST /public/clinic-signup` creates an organization in PENDING with
   the contact it gave; rate limited to 4 an hour per address.
2. The owner sees it in the review queue at `/admin/manage`. Approving
   (`POST /platform-admin/manage/organizations/:id/status`, or the review queue action) sets it VERIFIED and
   creates the owner account, or sets a password for it (`POST /platform-admin/manage/users/:id/password`).
   The clinic's password is one the owner hands over, and the account must change it at first sign-in.
3. The clinic signs in at `/staff`, adds its branch, its hours, its services with prices, and its photos. A
   service a clinic adds stays hidden until the owner activates it
   (`POST /platform-admin/organizations/:orgId/branches/:branchId/services/:serviceId/activation`).
4. When the clinic edits its public page it can send the change for review
   (`POST /organizations/:orgId/branches/:branchId/profile-submission`). Approving copies the values into the
   live tables; that copy is the only path that publishes.
5. The branch becomes bookable and appears in search once the organization is VERIFIED, the branch is active
   and at least one service is active. Until then the place is a directory entry with contact details only.

## Journey 4: the owner runs the platform

1. `/admin` signs in with the administrator password, and a TOTP code when enrolment is on
   (`POST /platform-admin/login`, then `/login/totp`).
2. The dashboard reads `/platform-admin/dashboard` and `/overview`: places, branches, bookings, visits,
   searches, and the queues that need a decision.
3. `/admin/manage` is the control panel. Every tab is a set of the routes in `05-api.md` under
   `/platform-admin/manage/*`. Deletions ask for a reason and the typed name, and land in the audit log. A
   clinic that has bookings cannot be deleted by mistake.
   The panel's lists are read, not scrolled: «المنشآت والفروع» shows twenty facilities a page with a search box,
   four orderings and a facility-kind filter, and any change to those goes back to the first page. Every list
   prints how many rows it is showing out of how many exist, so a page is never mistaken for the whole list.
   A field that can be emptied is named as such by its tab: an emptied box goes to the API as `null` (or, for a
   link the API nulls itself, as an empty string), while a field the row cannot be without — a name, a login
   email, a phone that is the only way into an account — is not offered for emptying or is refused with an
   Arabic sentence.
4. The «الرئيسية» tab edits the home page (`GET`/`PATCH /platform-admin/manage/homepage`) and the change is
   live on the next request; the page caches for 60 seconds.
5. The «الأتمتة» view reads `/platform-admin/automation/status`: whether messaging and push can deliver, the
   notification queue, reminders due, and the last run of each job.
6. His own phone alerts come from `/platform-admin/devices` (Expo) and `/platform-admin/push` (browser), both
   registered under his administrator session, never by a clinic user.
