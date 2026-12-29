# Store submission

What it takes to publish the patient app on Google Play, in order, with who does each step, the exact field or
artifact it needs, and what it costs. iOS is at the end: it costs money and none of it is started.

Written 10 December 2026 against the repo as it stands: app version `1.0.7`, `versionCode` 9, package
`com.motobas.health`, Expo SDK 58 on React Native 0.88.

`docs/STORE-PRE-SUBMISSION-AR.md` is the Arabic review of what would get the app rejected and why. This file is the
order of operations and the price list. Read both; they cover different things.

## The price list

| Item | Cost | What it is |
|---|---|---|
| Google Play developer registration | **US$25 once, not refundable** | Charged when the Play Console account is created. Needs a credit or debit card in his legal name; Google does not accept prepaid cards. If the identity details do not verify, the fee is not returned. |
| D-U-N-S number, Organization accounts only | **free** | Requested from Dun & Bradstreet. Google's own page warns about third parties that charge for it. Needs a registered business to attach it to. |
| Apple Developer Program, iOS only | **US$99 per year** | https://developer.apple.com/programs/enroll/ |
| Everything else on the Android path | **0** | Play review and hosting, the EAS build on the free plan, the web pages, the demo account, the screenshots. |

There is no cheaper legal way onto Google Play. The free route that already works is the APK handed out directly
(`docs/DEPLOY-FREE.md`), and it keeps working whether or not the store listing happens.

## Decide this before spending anything

**Personal or Organization Play account.** The type is chosen at signup and cannot be changed afterwards: Google's
documentation says a different type means a new account and re-registering the package names. This is the one decision
that costs the $25 twice if it is guessed.

Google's Play Console Requirements (§1.2) say developers providing "Health apps, such as Medical apps and Human
Subjects Research apps" must register as an Organization, and an Organization account needs a D-U-N-S number. Motobas
does not diagnose or advise, but the Health apps declaration form has a Medical feature group, and the honest entry for
this app is "Healthcare Services and Management" (scheduling medical appointments, connecting patients with providers),
which sits inside it. A personal account cannot publish an app Google classifies as a medical app.

Two routes, and what each costs in time rather than money:

- **Organization.** Needs a registered business with a D-U-N-S number and a working website (we have
  `https://motobas-web.onrender.com`). No closed-testing requirement. The D-U-N-S request is free but can take days
  to weeks.
- **Personal.** $25 now, no business needed, but every app on a personal account created after 13 November 2023 must
  run a closed test with **12 testers opted in continuously for 14 days** before it can apply for production access.
  If Google then treats the app as a medical app, the account is the wrong type and cannot be converted.

If a registered business exists or can be registered, the Organization route is the safer one. If not, the personal
route works, with the two week test accepted as part of the schedule and the classification risk understood. This is
his call, and it is the first thing to settle.

## Steps to a published Android release

`Ahmed` means he does it. `agent` means we do it in the repo or the console with his account, and he approves anything
that touches the live server.

| # | Step | Who | Needs | Cost | State |
|---|---|---|---|---|---|
| 1 | Decide the account type | Ahmed | the section above | 0 | waiting on him |
| 2 | Register the business and request a D-U-N-S number | Ahmed | legal entity name, address, phone, website | 0 | only on the Organization route |
| 3 | Create the Play Console account and pay | Ahmed | Google account, legal name and address, government ID, card in that name | **$25** | not started |
| 4 | Verify developer identity and contact details | Ahmed | ID and card, then the email and phone codes | 0 | after 3 |
| 5 | Choose the public support email | Ahmed | one address that will be printed on the listing | 0 | the app currently uses `johanydeep779@gmail.com` (`apps/mobile/src/legal.tsx`) |
| 6 | Create the review demo clinic and its staff login on production | agent, with his OK | a clinic, one branch, one service, two bookings, one staff login (email and password), written review steps | 0 | blocked on his approval to add data to the live server |
| 7 | Add the medical disclaimer and the emergency number inside the app | agent | one notice above «تأكيد الحجز», on the confirmation screen and in the footer of «حجوزاتي» | 0 | done: `apps/mobile/src/legal.tsx` `MedicalNotice` |
| 8 | Build the web page at `/delete-account` and deploy it | agent | `apps/web/app/delete-account/`, linked from `/privacy`, `/terms` and the sitemap | 0 | done: `https://motobas-web.onrender.com/delete-account` once this merges |
| 9 | Bump the version and build the production AAB | agent runs it, Ahmed approves the build | `npx eas-cli build -p android --profile production`, `versionCode` 10; the `eas-build-post-install` hook refuses a build whose API URL is missing, not https, or loopback | 0 on the free plan | not started |
| 10 | Check the artifact before uploading | agent | package `com.motobas.health`, `versionCode` 10, `targetSdk` 36, API URL `https://motobas-web.onrender.com/api/v1`, release not debug | 0 | after 9 |
| 11 | Install that exact build from internal testing and walk the review script on a real phone | Ahmed on the device, agent writes the script | the internal testing track, up to 100 testers | 0 | after 3 |
| 12 | Create the app in Play Console | Ahmed | name «دليل مطوبس», package `com.motobas.health`, default language Arabic, free, category Medical | 0 | after 3 |
| 13 | Store listing text and graphics | agent drafts, Ahmed uploads | the Arabic copy below, icon 512x512, feature graphic 1024x500, 2 to 8 phone screenshots | 0 | copy ready, screenshots not taken |
| 14 | App content declarations | Ahmed | the forms in the next section | 0 | not started |
| 15 | Internal testing release | Ahmed | upload the AAB to the internal track, add himself as a tester | 0 | after 9 |
| 16 | Closed testing: 12 testers for 14 days | Ahmed recruits, agent writes the feedback note | 12 Google accounts opted in continuously | 0 | personal accounts only |
| 17 | Apply for production access | Ahmed | Play Console's questions about the closed test, then review | 0 | after 16 |
| 18 | Production release | Ahmed | a staged rollout; 10% is enough to start | 0 | last |

## App content: the forms, and the answers that match this app

These are the Play Console fields that reject an app when they disagree with what it does. The answers below come from
reading `apps/mobile`, `apps/web` and the API, not from a template.

**Privacy policy.** `https://motobas-web.onrender.com/privacy`. Live, Arabic, non-editable page. Also reachable inside
the app from «حجوزاتي», «الحساب» and «الخصوصية وبياناتي».

**App access.** "All or some functionality is restricted". The patient side needs no account; the «الفريق» tab needs a
clinic login. Paste the demo email and password in the field (never in this repo) and the steps from step 6.

**Ads.** No, the app contains no ads. There is no advertising SDK in `apps/mobile/package.json`.

**Content rating.** Run the IARC questionnaire. Category: the medical or health option. Violence, sex, profanity,
controlled substances, gambling: no. User generated content, users interacting, sharing location, digital purchases,
unrestricted web access: no. Medical or health information: yes, the app lists medical places, their hours and their
services, and gives no diagnosis or treatment advice. Age band: 18 and over.

**Target audience.** 18 and over. Choosing an age band under 13 pulls the app into the Families policy, which is a
second set of requirements nobody needs here.

**Data safety.** "Yes" to collecting data, then the table below. Every row has to match the privacy policy, which
already says the app collects a name and a phone number and nothing else medical.

| Category | Data type | Collected | Shared | Required | Purpose |
|---|---|---|---|---|---|
| Personal info | Name | yes | no | yes, a booking needs it | App functionality |
| Personal info | Email address | yes, staff accounts only | no | yes for staff | Account management, App functionality |
| Personal info | Phone number | yes | no | yes | App functionality |
| Health info | Health info | yes, the service booked shows a health need | no | yes | App functionality |
| App activity | App interactions | yes, anonymous page and tap counters with no identifier | no | optional | Analytics |
| App activity | Other actions | yes, booking history | no | yes | App functionality |
| Device or other IDs | Device or other IDs | yes, the push token, staff devices only | no | yes for push | App functionality |

Then: data is encrypted in transit (yes, HTTPS only), users can request deletion (yes, see below), and the app is not
committed to the Families policy. Expo's push service receives the device token as a processor; it is not used for
advertising or analytics. "Health info" and "App interactions" are judgement calls: declaring them is the honest
reading and over-declaring is not penalised, while under-declaring is the most common reason a data safety form is
rejected.

**Health apps declaration.** Complete it. Tick the Medical group, then "Healthcare Services and Management". Do not
tick "Medical Device Apps": the app is not a regulated device and makes no diagnostic claim. This form is required of
every app, including apps with no health features, so it cannot be skipped.

**Data deletion.** Two questions. Does the app let users delete their account: yes, in the app. Web link where deletion
can be requested: `https://motobas-web.onrender.com/delete-account`, which explains the three routes (in the app, from
the page with the booking's own management code, or by email) and says what is kept.

**News app, government app, financial features, COVID-19 contact tracing.** No to all four.

**Package name registration.** Register `com.motobas.health` in Play Console. Play Console Requirements §3.4 asks for
it as part of Android developer verification, and it is the same registration that later covers installs outside Play.

## Account deletion, which is already half built

What exists today:

- A patient has no account, so the app deletes their data from inside the app: «الخصوصية وبياناتي» in «حجوزاتي» removes
  the name and phone from every booking saved on that phone, through `POST /bookings/manage/erase`. The booking stays at
  the clinic with its reference and time and without the name, which is what the clinic's records need.
- A staff account deletes itself from «الحساب» → «حذف حسابي», through `DELETE /auth/account`, and is refused when the
  person is the only owner of a clinic that still has bookings to come.

What is missing is nothing any more: the web page exists at `/delete-account`, because Play wants a deletion route for
people who no longer have the app installed. It offers three routes and is honest about which one applies: the in-app
erase, a self-service form that takes the booking reference and management code (the same pair the manage-booking page
uses, valid until 7 days after the appointment), and a prefilled email request for anyone without the code, answered
within 30 days.

Retention follows the published policy rather than a shorter story for the store form: a booking is kept 24 months from
its appointment and then deleted, and the visit notes, the visit forms and the attachments filed against it go with it.
Until then the booking stays at the clinic with its reference and its time, and the erase above removes the name and the
number earlier than that whenever the patient asks. The job that deletes at 24 months is `RetentionJobs` (see
`docs/OPERATIONS.md`); its delete switch is off until the owner opens it, and until then it only counts and logs.

## The Arabic listing

Title, 30 characters maximum: `دليل مطوبس الطبي`

Short description, 80 characters maximum: `دليل الأماكن الطبية في مطوبس وحجز مواعيد العيادات من غير حساب.`

Full description, 4000 characters maximum:

```
من البيت للعيادة على ميعاد.

دليل مطوبس الطبي هو دليل الأماكن الطبية في مطوبس وقراها، وحجز مواعيد العيادات من غير ما تعمل حساب.

إيه اللي تقدر تعمله:
• تدور على دكتور أو معمل أو صيدلية أو مستشفى بالتخصص أو بالقرية.
• تشوف العنوان ورقم التليفون ومواعيد العمل، وتتصل أو تفتح واتساب أو الاتجاهات بضغطة.
• تحجز ميعاد في العيادة من غير حساب: اسمك ورقم موبايلك وبس.
• تتابع حجزك برقمه، وتلغي الميعاد، وتشوف كل التغييرات اللي حصلت عليه.
• تمسح بياناتك من التطبيق في أي وقت.

للعيادات:
• دخول آمن للفريق: استقبال ودكتور ومدير، وكل واحد بيشوف اللي يخصه.
• الحجوزات والمواعيد والتقارير في مكان واحد، وإشعار جوه التطبيق عند وصول حجز جديد.

الخصوصية:
• بنجمع اسمك ورقم موبايلك بس. مفيش رقم قومي، ومفيش تاريخ مرضي، ومفيش نتائج تحاليل.
• البيانات بتتنقل مشفرة، ومش بنبيعها ولا بنستخدمها في إعلانات.
• تقدر تمسح بياناتك من جوه التطبيق، أو من صفحة حذف البيانات على الموقع.

مهم: التطبيق دليل وحجز مواعيد، ومش نصيحة طبية ولا بديل عن كشف الدكتور. في حالة طوارئ اتصل بـ123 فورًا.

أسعار الكشف بتظهر من العيادة، والدفع للعيادة نفسها كاش أو على صفحة الدفع بتاعتها.
```

Graphics:

- App icon, 512 by 512 PNG, under 1 MB. Resize `apps/mobile/assets/icon.png` (1024 by 1024 today); do not upload the
  launcher adaptive set.
- Feature graphic, 1024 by 500 PNG or JPEG. Brand name and one line: «دليل مطوبس الطبي» و«احجز عند دكتور في مطوبس».
- Phone screenshots, 2 to 8, PNG or JPEG up to 8 MB each, sides between 320 and 3840 px, 9:16 portrait, app interface
  only, no device frames and no added text. Capture at 1080 by 1920 or 1080 by 2400. The six that show what the app is:

  1. «بحث» with the search field and a specialty list
  2. the directory list with the village and specialty filters
  3. a place page with its hours and the call, WhatsApp and directions buttons
  4. picking an open slot for a service
  5. the booking confirmation with its reference number
  6. «حجوزاتي» with a booking and the cancel button, or «الخصوصية وبياناتي»

  Take them against the demo clinic with invented names. No real patient name, phone or booking goes into a
  screenshot (`AGENTS.md`).

## iOS, briefly

Nothing here is started, and the first line is the one that decides it: **the Apple Developer Program is US$99 per
year, and there is no free way to publish on the App Store.** An individual enrollment does not need a D-U-N-S number;
an organization enrollment does.

After that: the app has never been built for iOS (no `ios.buildNumber` in `app.json`, no iOS credentials), so the path
is enroll, `npx eas-cli build -p ios --profile production`, TestFlight internal testers, then an App Store Connect
record with bundle `com.motobas.health` and a SKU. Apple wants its own privacy labels (the same data list as above), a
support URL (the site root answers today; there is no `/support` page), screenshots at 6.9 inch and 6.5 inch iPhone sizes, and a decision on iPad:
`app.json` sets `supportsTablet: true` with `orientation: portrait`, and Apple expects an iPad app to work in both
orientations unless it declares full screen only. Turning `supportsTablet` off is the cheaper answer. Review notes and
the demo account are the same as on Play.

## Already done, so nobody repeats it

- Privacy policy and terms of use, written in Arabic, published and answering 200 today at
  `https://motobas-web.onrender.com/privacy` and `/terms`. Linked from inside the app (`apps/mobile/src/legal.tsx`).
- API and site deployed and answering on one host: `https://motobas-web.onrender.com`, with the API under `/api/v1`
  (`/api/v1/health` answers ok). The old `motobas-api.onrender.com` is suspended and serves nothing.
- Android APKs built and distributed directly, which is the free route and stays available.
- Account deletion inside the app, for patients and for staff, plus the web page Play asks for at `/delete-account`
  (see above).
- The medical boundary said inside the app: bookings are not medical advice, emergencies go to 123 or the nearest
  hospital, in `MedicalNotice` above the confirm button, on the confirmation screen and in «حجوزاتي».
- No sensitive permissions, no advertising SDK, no tracking SDK, no `expo-updates`. Twelve runtime dependencies, all
  Expo and React Native. This is what keeps the data safety form short and the review boring.
- HTTPS only, and the build fails without an https API address (`apps/mobile/scripts/check-api-url.mjs`).
- `targetSdk` 36 through Expo SDK 58, which meets Play's Android 16 (API 36) requirement for new apps since 31 August
  2026.
- The listing's privacy policy URL, and the identity behind it: `com.motobas.health`, version 1.0.7, `versionCode` 9.
- The live directory today: 119 places, all 119 marked verified and none unverified, 5 bookable services from 3 clinics,
  and no test clinic in the public services list.

## Blocked or unknown

1. Google's classification of this app, and therefore the account type, cannot be checked from outside. It is decided
   inside Play Console, which is why step 1 comes before the $25.
2. Whether a business with a D-U-N-S number exists: only he knows.
3. Whether his card is accepted for the $25: prepaid cards are refused, and the rest is unknown until he tries.
4. The EAS free plan's remaining build allowance this month is unknown until the build runs. `eas build --local` needs
   no allowance but needs the Android tooling on the machine.
5. No screenshots exist in the repo. They have to be captured from the real app.
6. There is no record in the repo that 1.0.7 has been run on a physical Android phone.
7. The demo clinic needs his approval, because it is data on the live server.
8. The demo clinic needs his approval, because it is data on the live server.
9. `app.json` has no splash configuration, so the default Expo splash shows and `assets/splash-icon.png` is unused.
   Cosmetic, not a rejection risk, but it is what a reviewer sees first.

## Sources

- Play Console Requirements, including the Organization requirement for health apps and package name registration:
  https://support.google.com/googleplay/android-developer/answer/10788890
- Registration fee, card types and identity verification:
  https://support.google.com/googleplay/android-developer/answer/6112435
- Testing requirements for personal accounts created after 13 November 2023:
  https://support.google.com/googleplay/android-developer/answer/14151465
- Health apps declaration form:
  https://support.google.com/googleplay/android-developer/answer/14738291
- Account deletion requirements and the web link:
  https://support.google.com/googleplay/android-developer/answer/13327111
- Target API level requirements:
  https://support.google.com/googleplay/android-developer/answer/11926878
- Listing graphics and screenshot sizes:
  https://support.google.com/googleplay/android-developer/answer/9866151
- Apple Developer Program price and enrollment:
  https://developer.apple.com/programs/enroll/
