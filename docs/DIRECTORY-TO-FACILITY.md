# Turning a directory place into a facility

`POST /api/v1/platform-admin/manage/directory-listings/:id/convert`
`POST /api/v1/platform-admin/manage/directory-listings/convert` (batch, with `dryRun`)

A place in the directory is information: a name, a village, a phone, a page. A facility is a row set the platform can
work with: an organisation, a branch and a service. Until a place is a facility it cannot be corrected by its owner,
cannot appear on a clinic page, and can never take a booking. This operation is what turns one into the other, for a
single place or a batch of them, from the admin panel («الأماكن» → «تحويل الأماكن لمنشآت»).

## What it writes

For one place, in one transaction:

1. **Organisation** — the place's own name, the type its kind maps to, the place's specialty, and the place's review
   decision **inherited**: a place that was verified becomes a verified facility, and the audit line records
   `verification: INHERITED_FROM_LISTING` so nobody later reads that as a fresh check.
2. **Branch** — in the place's village, with the place's address, phone and pin. A place that never published an
   address is filed under its village, and the audit line records `addressFromVillage: true`.
3. **One default service** — by kind («كشف» for a clinic, doctor, hospital or health unit, «تحليل طبي» for a lab,
   «أشعة» for a radiology centre, «طلب من الصيدلية», «قياس نظر», «مستلزمات طبية»). The catalogue row is shared: the
   first place of a kind creates it, every later place reuses it.
4. **The link** — the place's `organizationId` and `branchId` point at the two rows above.
5. **An audit line** — `DIRECTORY_LISTING_CONVERTED` with the reason the admin typed.

## What it never does

- **It sends nothing.** No owner account, no membership, no password, no message on any channel. A facility made here
  has no user behind it until somebody claims the place or the owner adds a member from the panel.
- **It never opens booking.** The default service is `CONTACT_ONLY`, which the booking service refuses outright
  (`BOOKING_SERVICE_CONTACT_ONLY`) and the place page shows as a phone call. The branch has no working hours, so no
  slot is ever generated for it either. Two locks, and the owner opens both himself when he is ready.
- **It never invents a village.** A place whose village has no row comes back as `NEEDS_VILLAGE` and is left alone. The
  village is what a patient filters by, and the wrong one is worse than none. Add the village first
  (`POST manage/villages` with the district and the name), then convert.
- **It never moves a place.** Coordinates are copied, never guessed.
- **It never touches a place that is already a facility.** A second run reports `ALREADY` and writes nothing, so a batch
  that failed halfway can be run again safely.

## The batch, and the count that comes first

`POST .../convert` with `dryRun: true` answers place by place and writes nothing:

```json
{ "considered": 154, "ready": 122, "already": 0, "needsVillage": 32,
  "villagesNeeded": [{ "villageNameAr": "برمبال", "places": 8 }],
  "addressFromVillage": 30, "organizations": 122, "branches": 122, "services": 122 }
```

A real run takes `limit` places (default 20, maximum 50) or an explicit `ids` list, one transaction per place, and
reports what it made, what was already done and what failed. A single failure does not undo the places that converted.

## Checking a batch

After a batch: the directory still lists the same number of places, a place page still answers 200, and the facility
appears on the place page as a contact-only facility. The panel's «الأماكن» header counts linked and unlinked places,
which is the number to watch.

## Notes for whoever runs this

- The site sleeps outside 08:00–00:00 (free Render instance), so batches and the check after them belong in that window.
- Every conversion is one audit line per place, with the reason typed once for the whole batch.
- Converting is not a migration: the place keeps its name, address, phone and pin and stays the source of them.
