# Booking Transaction Design v1.0

## 1. Slot and request semantics
- `DIRECT`: patient selects a persisted open `AvailabilitySlot`; booking is confirmed only after atomic capacity allocation and booking insert succeed in one database transaction.
- `REQUEST`: patient submits a preferred date/time or time window; booking remains `PENDING` and does not consume slot capacity until an authorized provider confirms it and selects/allocates a real slot.
- `CONTACT_ONLY`: directory listing has contact details but no online booking workflow.

## 2. Direct booking transaction
1. Validate service, branch, provider activation, verification, and direct-booking eligibility.
2. Validate idempotency key and return the original response if the same operation was already committed.
3. In one transaction, conditionally increment `availability_slots.booked_count` only where `status = OPEN` and `booked_count < capacity`.
4. If zero rows are updated, return `409 SLOT_UNAVAILABLE` and offer refreshed availability.
5. Insert booking with `CONFIRMED`, selected slot, UTC start/end, patient contact snapshot, and public reference.
6. Insert immutable booking event.
7. Insert notification outbox event in the same transaction.
8. Commit. A worker sends notifications asynchronously; message failure does not roll back the booking.

## 3. Request booking transaction
1. Validate provider/service accepts request mode.
2. Create booking as `PENDING`, without a slot allocation.
3. Set `expires_at` using the provider's configured response SLA.
4. Insert booking event and notification outbox event in the same transaction.
5. On provider confirmation, require an authorized actor and allocate a selected available slot atomically; update booking to `CONFIRMED` in the same transaction.
6. On rejection or expiry, update state and write an event. No slot capacity is consumed.

## 4. Cancellation and rescheduling
- State transition service is the only path to change booking status.
- Cancellation of a slot-backed booking decrements capacity in the same transaction, guarded so the decrement occurs once.
- Reschedule allocates the new slot before releasing the old slot within one transaction; if new allocation fails, retain the old booking unchanged.
- Every transition stores actor, timestamp, prior/new state, reason, and relevant non-sensitive metadata.

## 5. Idempotency
- Require `Idempotency-Key` for public booking creation and provider actions that can be retried.
- Scope key by operation and normalized phone/contact; store request hash and response reference.
- Reusing a key with a different request body returns conflict.
- Keep idempotency records longer than the maximum client retry window; define retention during implementation.

## 6. Concurrency and time
- Persist timestamps in UTC (`timestamptz`).
- Render all Motobas schedules in `Africa/Cairo`.
- Test daylight-saving transitions and local date boundaries.
- Use conditional updates or row locks for capacity; do not rely on frontend availability checks.
- Availability shown to a patient is informational until booking transaction commits.

## 7. Notification outbox
- Booking transaction writes an outbox event, not a direct network call.
- Worker claims due events, sends via channel adapter, records provider message ID and delivery state.
- Retry only retryable errors with bounded exponential backoff.
- Deduplicate by outbox event key + channel + template version.
- Respect purpose/channel consent and approved WhatsApp templates.
