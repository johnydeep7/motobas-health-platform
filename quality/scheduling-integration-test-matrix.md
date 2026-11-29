# Scheduling integration test matrix

These are required PostgreSQL integration tests. They are not claimed as executed in this build environment.

| Area | Test | Expected result |
|---|---|---|
| Weekly rules | Sunday rule (`weekday=0`) | Slots generated only on Sundays in the effective date range |
| Weekly rules | Effective start/end boundaries | Inclusive effective dates respected |
| Weekly rules | Overlapping time ranges on same weekday and overlapping date ranges | API returns conflict; PostgreSQL exclusion constraint is final authority |
| Weekly rules | Adjacent windows 09:00–10:00 and 10:00–11:00 | Both accepted |
| Exceptions | Closed date | All future unbooked slots for that service/date are closed |
| Exceptions | Replacement hours | Old unbooked slots closed; replacement slots generated |\n| Exceptions | Replacement window contains previously generated identical slot keys | Previously closed, unbooked matching slots reopen without duplicates |
| Exceptions | Booked slot inside newly closed date | Slot closed to new booking; existing booking retained |
| Duration/buffer | 20-minute duration, 10-minute buffer, 09:00 start | Starts at 09:00, 09:30, 10:00, ... |
| Capacity | Capacity 3 | One slot row permits at most three atomic allocations |
| Idempotency | Generate same service/date range twice | Second run inserts zero duplicate slots |
| Doctor overlap | Two offerings for same doctor with overlapping intervals | Second generation fails with conflict |
| Doctor overlap | Two offerings for same doctor with adjacent intervals | Both generations succeed |
| Concurrent booking | Two requests compete for final capacity | Exactly one allocation succeeds |
| Timezone | Cairo winter date, 09:00 | Stored instant is 07:00 UTC |
| Timezone | Cairo summer date, 09:00 | Stored instant is 06:00 UTC |
| DST | Local times around spring-forward/fall-back transition | Must be tested against target tzdata; nonexistent local time rejected |
| Authorization | Non-member requests schedule mutation | 403 |
| Authorization | Branch-scoped member mutates a different branch | 403 |
| Public availability | Unverified organization or doctor | Empty list |
| Public availability | Inactive branch/service or full slot | Slot not returned |

Before public release, also test exception changes racing with booking allocation and schedule generation racing with doctor-wide exclusion constraints.
