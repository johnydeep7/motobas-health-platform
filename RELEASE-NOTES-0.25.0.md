# 0.25.0

## Unconfirmed places are now listed, clearly marked
The owner asked for doctors to be added from web search even when they are not confirmed. The public directory now lists them, with the difference visible on every card.

- `GET /api/v1/directory/listings` returns UNVERIFIED rows by default and never returns REJECTED ones. Each item carries `verification: "VERIFIED" | "UNVERIFIED"`, and the response adds `verified` and `unverified` counts. Source URLs, notes, field status and conflicts still never leave the admin screens.
- The page shows a «لسه بيتأكد» badge and a "بيانات من مصدر عام، اتصل وأكد قبل ما تروح" line on unconfirmed cards, and the header reads "N مكان · منهم X اتأكدوا وY لسه بيتأكدوا". Confirmed places sort first inside each specialty.
- `DIRECTORY_SHOW_UNVERIFIED=false` on the API goes back to verified-only. Default is on, as asked.
- The page itself is still behind `PUBLIC_DIRECTORY_ENABLED` and still off, so nothing is public until the owner turns it on.

## 8 more places, from public pages
Added to the seed as UNVERIFIED, each with its source URL. 62 entries now.

| Place | Specialty | Village | Phone |
| --- | --- | --- | --- |
| عيادة د. سعد شرف للأمراض العصبية والطب النفسي | مخ وأعصاب وطب نفسي | مطوبس | 01001545191 |
| مركز الحوشي لجراحة الأنف والأذن والحنجرة | أنف وأذن وحنجرة | مطوبس | 01006259551 |
| مركز الحياة للتخاطب وتنمية المهارات (د. دينا أحمد عطية) | تخاطب وتنمية مهارات | مطوبس | 01038489262 |
| عيادة العظام د. باسم رفاعي | عظام | مطوبس | 01012000656 |
| عيادة د. أحمد ماهر لطب الأطفال | أطفال وحديثي الولادة | مطوبس | لا يوجد |
| عيادة د. محمد طليس | تخصص غير محدد | مطوبس | 01211331447 |
| عيادة د. منى فؤاد السايس | تخصص غير محدد | مطوبس | 01507636366 |
| عيادة العظام د. إيهاب جعفر | عظام | مطوبس | 01091421567 |

Sources: seven from medical-swift.com clinic pages, one from a public Facebook page copied to yellowmega, one from eg.locale.online (Facebook copy). All are third-party listings, so every field is SINGLE, not CORROBORATED.

Two notes on honesty of the data:
- The medical-swift pages say their data comes from the Ministry of Health registry. That is the site's own claim on its own domain, not a Ministry page, so it is recorded as a third-party listing and not as official.
- Three entries have no stated specialty on their source page. They are stored as «تخصص غير محدد» rather than guessed.

## Verified here
- `npm run typecheck`, `npm run build:api`, `npm run build:web` pass.
- Full integration suite: **72/72** pass. The verified-only contract is still tested (API started with `DIRECTORY_SHOW_UNVERIFIED=false`), and a new test starts a second API with the default and checks that an unverified row is listed, marked `UNVERIFIED`, and still exposes no sources or notes.
- `npm audit --omit=dev`: 0 vulnerabilities.
- Browser run at 390px and 1280px with a seeded database: unconfirmed cards show the badge and the call-first line, confirmed ones sort first, counts read correctly, no horizontal overflow, no console or failed-request errors.

## Still not run
- Docker/compose, real Telegram, real Paymob, real money, push, native Android/iOS. Legal/tax and independent security review still open.
- Nobody has called any of these numbers. Every entry is a copy of what a public page said.
