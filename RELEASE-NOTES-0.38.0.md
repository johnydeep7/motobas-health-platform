# 0.38.0

## The app now shows the place page the web shows

The facility page (`/clinic?id=<branchId>`) shipped on the web in 0.37.0; the app was still showing the older clinic
card. The app's place page now carries the same content, in Arabic RTL, for every place type:

- the photo strip (photos the place uploaded first, then the links it published);
- the offers band, with each offer's dates read the way the web reads them;
- the catalogue, grouped the way the place filed it, with each item's price and a «متوفر / غير متوفر» badge;
- the opening hours, where the published booking schedule wins over the hours typed in, because those are the hours
  appointments are actually generated from;
- the bookable services with prices, booking mode and the nearest free appointment, and the booking flow unchanged.

The type still decides the order: a pharmacy leads with its products, a complex with its departments, a clinic with its
services. The page rules live in `apps/mobile/src/facility.ts` and mirror `apps/web/app/_lib/facility.ts`, so the two
surfaces word the same place the same way.

A directory place that is linked to a facility now offers «افتح صفحة المكان» on the phone, so a pharmacy or a lab with
no bookable services is reachable too: `GET /directory/listings/:id/booking` returns the linked organization's
`branches`, and each service carries its `branchId`.

## A clinic-wide staff member can sign in again

`StaffScreen` kept only memberships that had a branch, so the owner created together with its clinic (no branch), and a
receptionist or doctor added for all branches, were told «الحساب مش مربوط بفرع» and signed out. On the web that account
was already fixed by landing it on the clinic's first branch; the app now does the same:

- a membership with no branch becomes one entry per active branch, and the person lands on the first one, which is
  where services, hours, phone booking and the clinic page live;
- a membership tied to one branch is untouched;
- a session saved by an older build is repaired on the next open, without asking for the password again;
- a clinic with no active branch says so («مفيش فرع مفعّل لسه») instead of signing the person out.

The app cannot list a clinic's branches through `GET /organizations/:id`, which is owners and managers only, so there is
now a small read-only endpoint for it:

`GET /organizations/:organizationId/branches` — any active member of the clinic. Returns `clinicWide`, the member's
`role`, and the branches (`id`, `name`, `addressLine`, `phone`, `isActive`, `villageNameAr`). A member tied to one
branch sees only that branch; a clinic-wide member sees them all. No session gets 401, a member of another clinic gets
403.

## Mobile

- `versionName` 1.0.5, `versionCode` 7, `appVersionSource` switched to `local` so the build number comes from
  `app.json` instead of the EAS server record.
