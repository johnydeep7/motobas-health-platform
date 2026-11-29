# Booking lifecycle integration test matrix — v0.5.0

These are required PostgreSQL-backed tests. They are not represented as executed by the static validation in this release.

| ID | Scenario | Expected result / invariant |
|---|---|---|
| BL-01 | Confirm a PENDING REQUEST with an OPEN future slot | Booking becomes CONFIRMED; slot booked_count increments once; slotId and confirmed times are set |
| BL-02 | Confirm a DIRECT booking | HTTP 409; no slot counter change |
| BL-03 | Confirm a PENDING REQUEST with full/closed/past/wrong-service slot | HTTP 409; booking remains PENDING; no capacity consumed |
| BL-04 | Two staff confirm same pending booking concurrently | Exactly one succeeds; exactly one slot allocation and one transition event |
| BL-05 | Two pending bookings compete for final slot capacity | At most one confirmation succeeds; booked_count never exceeds capacity |
| BL-06 | Cancel a confirmed booking | Status CANCELLED; booked_count decrements once; event, audit, outbox written |
| BL-07 | Two cancellation requests race | One succeeds; second receives 409; booked_count decrements once |
| BL-08 | Cancel PENDING request | Status CANCELLED; no slot counter update |
| BL-09 | Cancel CHECKED_IN or terminal booking | HTTP 409; no state or capacity mutation |
| BL-10 | Reschedule CONFIRMED booking to available slot | New slot increments; old slot decrements; booking points to new slot; all in one transaction |
| BL-11 | Destination slot unavailable during reschedule | HTTP 409; old booking/slot remain unchanged |
| BL-12 | Two reschedules race from same old slot | At most one succeeds; no capacity leak or double release |
| BL-13 | Reschedule CANCELLED/COMPLETED/NO_SHOW/EXPIRED/REJECTED/PENDING | HTTP 409; no mutation |
| BL-14 | Patient uses valid management token | Restricted booking view returned; patient name/phone and internal IDs omitted |
| BL-15 | Invalid/expired management token | HTTP 401; no booking mutation |
| BL-16 | Public cancellation races with provider cancellation | Exactly one transition; capacity released once |
| BL-17 | Staff from another organization/branch attempts mutation | HTTP 403 or scoped 404; no mutation |
| BL-18 | Outbox event is written | Event is in DB transaction; no external message is sent by this release |
| BL-19 | Transaction fails after destination allocation in reschedule | Entire transaction rolls back; old slot remains allocated, destination counter unchanged |
| BL-20 | Retry original create with same phone/idempotency key | Existing booking returned; management token is not re-issued |

## Concurrency harness notes

- Run against PostgreSQL, not SQLite or mocked Prisma.
- Use barriers so requests begin at the same time.
- Assert both row state and aggregate `booked_count` after each race.
- Include a transaction-abort injection between allocation and booking update to prove rollback.
- Assert exactly one `BookingEvent` and `AuditLog` for each successful transition.
- Verify that a failed transition creates no outbox row.
