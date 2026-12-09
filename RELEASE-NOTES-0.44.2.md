# 0.44.2

## A معمل books the way it actually can

Labs were the gap: a معمل could list a test and still have no way for a patient to book it, and a test with no
published slots could open a booking form that could never be sent. Nothing about a lab needed new hours machinery.
A lab takes bookings the same way a clinic does, and the defect was that pages never asked whether the booking they
offered could actually be accepted.

- **One answer to "can this be booked", shared by every page.** The API now works out a `bookingState` for each
  service and sends it with the search results, the service detail, the facility page and the directory listing:
  `BOOKABLE` (direct booking with a slot), `REQUEST` (the place confirms), `CONTACT_ONLY` (a phone call) and
  `NO_SLOTS` (direct booking with nothing published to pick). A lab's tests default to `REQUEST`, so a new lab can
  take requests from its first day and only shows pickable slots once it has published hours.
- **No booking form that cannot be sent.** A direct service with no open slot now says so and offers the phone
  instead of a `احجز` link, on search, the facility page and a linked directory place. Contact-only services never
  open a booking form anywhere.
- **The booking page trusts the service, not the link.** A stale or shared `/book?...&mode=` link can no longer put
  a request-only service into a slot picker, or the reverse. A contact-only service shows the honest panel with the
  place's phone number.
- **A place is called a place where it is not a clinic.** A lab's page, staff panel and booking flow say المعمل or
  المكان instead of العيادة, and its staff tabs read بيانات المعمل.
- **The mobile app reads the same state**, so the app and the web agree about what can be booked.

Tests: unit cases for the state helper, an integration case that a lab branch with a request service reports
`REQUEST` while a direct service with no slot reports `NO_SLOTS`, component cases that a slotless or contact-only
service offers no booking link, and a route case that the booking page follows the service's mode over the link's.
