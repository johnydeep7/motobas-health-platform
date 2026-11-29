# Directory seed (Metoubes and nearby villages)

Version 0.21.0 (seed first added in 0.20.0). Information-only listings of hospitals, pharmacies, doctors and family health units, collected from public pages on 2026-11-26.

## Policy
- Names, addresses and phones are copied exactly as the source shows them. Nothing is invented. Missing data stays empty.
- Every entry has at least one source URL (`tier`: THIRD_PARTY_LISTING or NEWS). No official Ministry of Health or governorate directory with addresses and phones was found, so **no entry is verified**.
- Every entry is imported as UNVERIFIED and is **not public**. `GET /directory/listings` returns VERIFIED rows only, without sources or notes.
- Verify (or reject) with `POST /platform-admin/directory-listings/:id/review` after the user or the provider confirms. It is audited. Review queue: `GET /platform-admin/directory-listings?status=UNVERIFIED` (with counts per specialty and status).
- Listings are not bookable. A provider that wants bookings still registers as an Organization and goes through the normal review.
- Re-running the import refreshes only UNVERIFIED rows. It never changes a verification decision.

## Import
`npm run db:deploy` then `npm run directory:import` (or pass another JSON file). Data: `prisma/seed/directory-metoubes.json`.

## Corroboration (added in 0.21.0)
Each field gets a status: CORROBORATED (two different publishers give the same value, or the provider's own site plus one listing), SINGLE, CONFLICT (sources disagree, the value is not stored) or MISSING. Listing sites can copy from each other (many take data from Facebook or Google), so CORROBORATED is a screen, not proof. It never makes an entry public: only an admin VERIFIED decision does.

Total 39 entries, all UNVERIFIED and hidden.

| التخصص | عدد | وجود مؤكد من مصدرين | عنوان مؤكد من مصدرين |
|---|---|---|---|
| طب الأسرة | 13 | 3 | 0 |
| مستشفى | 5 | 3 | 2 |
| صيدلية | 5 | 2 | 1 |
| أسنان | 3 | 1 | 1 |
| أطفال وحديثي الولادة | 2 | 1 | 1 |
| معمل تحاليل | 2 | 0 | 0 |
| جراحة أطفال | 1 | 1 | 1 |
| علاج طبيعي | 1 | 1 | 0 |
| ممارس عام | 1 | 1 | 1 |
| روماتيزم ومفاصل | 1 | 0 | 0 |
| جراحة أورام الثدي والغدد | 1 | 1 | 1 |
| نساء وتوليد وخصوبة | 1 | 0 | 0 |
| قلب وأوعية دموية | 1 | 0 | 0 |
| أشعة | 1 | 1 | 0 |
| جلدية وتجميل وليزر | 1 | 0 | 0 |

Conflict resolved: Dr. Reda Elqady has clinics in several places (his own site lists Desouk, Metoubes, Dokki and others). The Metoubes address is on his own site and four listings.

Still conflicting or doubtful (not stored or flagged):
- Phones: Dr. Ahmed Ghaida, Dr. Mohamed El-Sayed Morei, Dr. Menna El-Khatib and مستشفى مطوبس العام have conflicting phone numbers across sources, so none is stored.
- Dr. Abdel Hamid El-Sanhoury: only one listing places a clinic in Metoubes, others say Alexandria. Likely not in Metoubes.
- Dr. Menna El-Khatib: Metoubes appears on one site only, others say Alexandria.
- مستشفى مطوبس العام and المركزى are probably one hospital.

Only a phone call, a visit or the provider can confirm: current phone numbers, opening hours, licence status (the medical syndicate lookup is not public), whether a listed clinic still operates, and the exact unit names of the village family health units. Unlicensed clinics and labs are reported in Metoubes by news, so verification before publishing matters (youm7 2026-11-14, ahram 2026-04-29).

## Known gaps

- Third-party listing sites and news items are secondary sources. They can be stale. The central hospital is reported under construction, and مستشفى مطوبس العام and المركزى may be one facility.
- Dr. Reda Elqady is listed under Metoubes by one site and under Desouk by another. Confirm first.
- Family health units come from news items and a 2022 governor statement: the village is known, the exact unit name, hours and phone are not.
- Coverage is partial: only what the pages showed. Villages of the markaz were not exhaustively searched. Private clinics, labs and pharmacies in the villages are mostly missing.
- No map coordinates were collected.

## Public page (added in 0.24.0)

The public directory lives at `/directory` in the web app and is **off by default**. Set `PUBLIC_DIRECTORY_ENABLED=true` (web app env; the Docker image takes it as a build arg, see `infra/Dockerfile.web`) and the page lists the entries an admin has verified. While it is off the page shows a short "not published yet" notice and the nav link is hidden.

What the page can and cannot do:
- It reads `GET /api/v1/directory/listings`. REJECTED rows are never returned. UNVERIFIED rows are returned by default (the owner asked for places to be listed before they are confirmed) and the page marks each of them «لسه بيتأكد» with a line telling people to call first. Set `DIRECTORY_SHOW_UNVERIFIED=false` on the API to go back to verified-only. Source URLs, notes, field status and conflicts never leave the admin screens.
- Turning the flag on with an empty database shows an empty state, not an error. The seed currently has 62 entries, all UNVERIFIED, so every card carries the «لسه بيتأكد» badge until an admin verifies it.
- Filters are specialty and village, built from the verified rows that exist.
- Each card shows kind, name, village, address, phone and a "call" link. A local number `01xxxxxxxxx` becomes `tel:+201xxxxxxxxx` in the link; the number displayed is the stored one.

## Label normalization (added in 0.24.0)

The same specialty or village is spelled more than one way across sources (`أطفال وحديثي ولادة` / `أطفال وحديثي الولادة`, `أبيانه` / `إبيانة`). The importer maps those known variants to one canonical label so the public filter and the admin counts do not split into near-duplicates. Only these two label fields are normalized; names, phones and addresses are always stored exactly as the source gave them. The map is in `scripts/lib/directory-import.mjs` (`SPECIALTY_VARIANTS`, `VILLAGE_VARIANTS`); add an entry there when a new variant shows up.
