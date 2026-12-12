# 0.37.0

## A page per place, shaped by what the place is

`/clinic?id=<branchId>` is now a full facility profile instead of a clinic card. The same page serves every type, and
the type decides what it leads with:

- **Clinic / individual practice** — services and booking first, then any extra items.
- **Laboratory / radiology** — the tests and scans with prices and the next free appointment first.
- **Pharmacy / optics / medical supplies** — the product catalogue with prices and availability first.
- **Hospital / medical complex** — the departments and their services first.

Five new organization types (`PHARMACY`, `HOSPITAL`, `MEDICAL_COMPLEX`, `OPTICS`, `MEDICAL_SUPPLIES`) so those places
can exist as facilities with a page of their own, not only as directory rows. Existing organizations are untouched.

Every page now carries: the intro, the photo strip, an offers band, the catalogue, the bookable services, the opening
hours, the map and the doctors. Empty sections do not render at all, so a place that published nothing looks tidy
rather than broken.

## What a facility controls, the admin controls too

Two new tables behind one shared service (`FacilityPageService`):

- `facility_items` — name, description, free-text group, price, `isAvailable`, `isVisible`, order.
- `facility_offers` — title, details, optional start and end date, `isVisible`. An offer stops showing by itself once
  its end date passes, and one that has not started yet is not shown early.
- `branch_photos` — the uploaded photos, stored in the database because the platform runs on free hosting with no file
  storage. The browser shrinks a photo to 1400px JPEG before sending, so one photo is a few hundred kilobytes; the API
  refuses anything over 1.4 MB, anything that is not JPEG/PNG/WebP, and any bytes that do not match their declared
  type. Eight photos per branch. Served from `GET /directory/branches/:branchId/photos/:photoId` with a one-week
  immutable cache.

Facility screens: `صفحة المكان` in the staff panel (owner and manager only; a receptionist cannot change the page).
Admin screen: a new `صفحات المنشآت` tab listing every organization and branch, with the same editor, so the admin can
fix anything a facility left wrong. Every change is audited, tagged `USER` or `ADMIN`.

The staff endpoints are scoped by the existing membership guard: a member tied to one branch cannot reach another
branch, and a member of one organization gets 403 on another organization's page. The public page only ever shows
`isVisible` items and running offers.

## The hours bug on the public page

The page said «العيادة لسه ما سجلتش مواعيد العمل» while the schedule screen had published hours, because it read the
free-text opening hours and ignored the published schedule rules. The API now derives `facility.publishedHours` from
the active schedule rules of the branch's active services, and the page prefers those, falls back to the free-text
hours, and only says "not recorded" when both are empty. Today's line uses the same source, so a clinic that only ever
published a schedule now shows «النهارتن: 9:00 ص إلى 1:00 م».

## Verified here

- `npm run typecheck` (api and web) passes; `npm run build:api` and `npm run build:web` pass.
- Web suite: **272/272** pass, including a new unit test file for the page helpers (shape, headings, prices, grouping,
  hours preference, offer validity).
- Integration suite: **155/155** pass across the whole API suite, including a new `facility-page.integration.test.mjs`
  with 9 tests: item create/hide/availability/delete and what the public page shows at each step; offers running,
  expired, future and hidden; photo upload, public serving with caching, cross-branch 404, and a wrong-type rejection;
  another facility's owner and a receptionist both refused; published hours reaching the page with no free-text hours;
  the admin editing and deleting with audit rows; a pharmacy page shaped as products; an empty page returning empty
  lists.
- Production database migrated (`20261207210533_facility_page`). Two older migrations (`doctor_appointment_minutes`,
  `listing_organization`) existed in the schema but were never recorded in the migration history — their columns,
  index and foreign key were already present — so they were marked as applied first, otherwise `migrate deploy` would
  have failed on the existing columns.

## Live verification caught one more gap

- The admin's "create organization" form offers the five new types, but the API's `OrganizationCreateDto` still
  validated against a hard-coded list of the four old types, so creating a pharmacy, hospital, medical complex,
  optics shop or medical-supplies shop failed with "type must be one of the following values: CLINIC, LABORATORY,
  RADIOLOGY, INDIVIDUAL_PRACTICE". The list is now read from the Prisma enum, so a new type can never be rejected
  there again. `admin-manage` + `facility-page` integration tests: 14/14 pass after the change.

- The photo picker decoded every file with `createImageBitmap` and gave up if it failed, which older iOS Safari
  cannot do — those phones would have failed every upload with «مش قادرين نقرأ الصورة». It now falls back to an
  image element before giving up. (Found while uploading the first real photo through the browser.)

## Not done here

- The mobile app still shows the free-text hours on its clinic screen; the new catalogue, offers and photos are web
  only until the app screens are built and a new APK is shipped.
- No real photos exist yet: the upload path was proven with a generated test image.
