# 0.50.0

## One hourly report, two levels, over the bookings that already exist

The platform already counts bookings by the hour inside its statistics page. This release puts that grouping where it
belongs on its own: one report that answers «which hours actually fill up», read by a facility on its own screen and by
the owner across the whole platform. Both levels ask the same service, so the same booking is counted the same way at
both, and neither number can drift from the other.

It ships behind an eighth switch, **HOURLY_REPORTS**, off like every other switch in this release. With it off both
endpoints answer `{ enabled: false }` and no screen draws anything.

### A real grouping, not an estimate

`apps/api/src/reports/hourly-report.ts` counts the bookings the platform already holds, in the hour of the Cairo day
they are for. A booking counts in the hour it is booked for, a quiet hour is a zero rather than a missing row, and a
cancelled booking holds no hour. Every hour of the day is listed, the peak is the fullest single weekday-and-hour cell,
and the answer says which window it covered so a quiet week is never read as a quiet hour.

### Bounded, twice

- The window is at most 31 days. A longer request is trimmed to the most recent month and the answer says
  `clamped: true`; a window ending in the future stops at today; a week is the default when nobody dated it.
- The read stops at 20,000 rows and the answer says `truncated: true`, so a capped read never looks complete.

### The two levels

- `GET /bookings/organizations/:organizationId/reports/hourly` and `…/branches/:branchId/reports/hourly` for a facility,
  behind the same membership and role guards as its statistics: an owner or a manager, and another facility's owner is
  refused.
- `GET /platform-admin/reports/hourly` for the owner: the whole platform, or one facility with `?organizationId=`.
- Every read is audited as `HOURLY_REPORT_VIEWED` with the window, whether it was clamped, and whether it was capped.

The staff panel and the admin panel each draw the report under their existing statistics, with a week or a month to
choose from, and say when a window was trimmed or a read capped.

### Tests

Seven unit cases on the grouping: every hour listed with zeros kept, the Cairo hour and day rather than UTC, only the
statuses that still hold a time, the peak and the grid, an empty report that invents no peak, the window clamp in every
shape, and the truncation flag. Six API integration cases against a real database: both levels silent while off; a
facility counting only its own bookings by Cairo hour; the branch report against the facility one; the platform-wide
report and the owner narrowing it to one facility; another facility refused and a reception member refused; a year
trimmed to a month; and off again. Five web cases: nothing drawn while off, the real hours with quiet ones shown as
zero, the facility passed through, the trimmed and capped caveats, and a failed read saying so instead of showing an
empty report.

The full web suite and the existing reports, booking and directory API suites stay green.
