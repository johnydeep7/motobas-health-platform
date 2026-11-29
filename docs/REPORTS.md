# Day report, statistics and forecast

## Who sees what
- Clinic branch (OWNER, MANAGER, RECEPTION, DOCTOR): `GET /bookings/organizations/:org/branches/:branch/day?date=YYYY-MM-DD` and `.../analytics?days=14..90`. A member who is only a DOCTOR sees only bookings of their own services.
- Whole clinic (clinic-wide OWNER or MANAGER only): `GET /bookings/organizations/:org/day` and `/analytics`.
- Platform admin: `GET /platform-admin/reports/day?date=&organizationId=` and `/reports/analytics` (all clinics or one). Under `/platform-admin` because the admin cookie is path-scoped.
- Another clinic's staff get 403. No token gets 401.
- Screens: web `/staff` (button "التقارير والإحصائيات"; clinic-wide owners pick "كل الفروع"), web `/admin`, mobile staff tab "التقارير" (branch-level membership), mobile admin tab "التقارير".

## Privacy
- The day report returns full booking details (name, phone, service, doctor, time, payment, notes) only to people who already have access to that clinic's bookings, or the platform admin.
- Statistics are aggregates only: counts, rates, hours, services. No names or phones leave the statistics code (tested).
- Every view writes an audit row (`BOOKINGS_DAY_VIEWED`, `ANALYTICS_VIEWED`) with the date and counts, never patient data.

## Statistics
Cairo calendar days. Bookings per day, average per weekday, per hour, service mix, cancel rate, no-show rate (among bookings that were attended or no-show), new vs returning patients (a returning patient had an active booking before the period, within the data we hold), and trend (second half of the period against the first half, shown only with at least 5 bookings before).

## Forecast (simple on purpose)
Next 7 days = average of the same weekday in the previous 4 weeks, never below what is already booked, with the low and high of those 4 weeks as a range. Confidence: `insufficient` (under 10 active bookings or under 14 days: no forecast shown), `low` (under 40), `medium` (never higher). It ignores holidays, season, and new doctors or schedules. Treat it as an estimate.

## Not done
- Day report can be downloaded as CSV (web, opens in Excel). No PDF export, no export of statistics, no export on mobile.
- Mobile staff reports use the first branch membership; clinic-wide view is on the web.
- Not tested on a real phone. Charts are plain SVG (web) and View bars (mobile), no chart library.
