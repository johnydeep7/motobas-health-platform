-- PostgreSQL integrity constraints. Apply after the Prisma-generated baseline migration.
-- This file is intentionally a single migration script; do not append/run it twice.

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE branch_services
  ADD CONSTRAINT branch_services_valid_capacity CHECK (capacity > 0),
  ADD CONSTRAINT branch_services_valid_buffer CHECK (buffer_minutes >= 0),
  ADD CONSTRAINT branch_services_valid_duration CHECK (duration_minutes IS NULL OR duration_minutes > 0),
  ADD CONSTRAINT branch_services_valid_price CHECK (price IS NULL OR price >= 0);

ALTER TABLE availability_slots
  ADD CONSTRAINT availability_slots_valid_range CHECK (ends_at > starts_at),
  ADD CONSTRAINT availability_slots_valid_capacity
    CHECK (capacity > 0 AND booked_count >= 0 AND booked_count <= capacity);

ALTER TABLE schedule_rules
  ADD CONSTRAINT schedule_rules_valid_weekday CHECK (weekday BETWEEN 0 AND 6),
  ADD CONSTRAINT schedule_rules_valid_date_range
    CHECK (effective_to IS NULL OR effective_to >= effective_from),
  ADD CONSTRAINT schedule_rules_valid_time_range
    CHECK (
      start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      AND end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      AND end_time > start_time
    );

ALTER TABLE schedule_rules
  ADD CONSTRAINT schedule_rules_no_overlap
  EXCLUDE USING gist (
    branch_service_id WITH =,
    weekday WITH =,
    daterange(effective_from, COALESCE(effective_to, 'infinity'::date), '[]') WITH &&,
    int4range(
      (split_part(start_time, ':', 1)::integer * 60) + split_part(start_time, ':', 2)::integer,
      (split_part(end_time, ':', 1)::integer * 60) + split_part(end_time, ':', 2)::integer,
      '[)'
    ) WITH &&
  )
  WHERE (is_active);

ALTER TABLE schedule_exceptions
  ADD CONSTRAINT schedule_exceptions_valid_time_range
    CHECK (
      (is_closed = TRUE AND start_time IS NULL AND end_time IS NULL)
      OR
      (
        is_closed = FALSE
        AND start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND end_time > start_time
      )
    );

ALTER TABLE bookings
  ADD CONSTRAINT bookings_confirmed_time_pair
    CHECK (
      (confirmed_start_at IS NULL AND confirmed_end_at IS NULL)
      OR
      (confirmed_start_at IS NOT NULL AND confirmed_end_at IS NOT NULL AND confirmed_end_at > confirmed_start_at)
    ),
  ADD CONSTRAINT bookings_direct_requires_slot CHECK (mode <> 'DIRECT' OR slot_id IS NOT NULL),
  ADD CONSTRAINT bookings_pending_request_has_no_slot CHECK (mode <> 'REQUEST' OR status <> 'PENDING' OR slot_id IS NULL),
  ADD CONSTRAINT bookings_online_mode_not_contact_only CHECK (mode <> 'CONTACT_ONLY');

-- Doctor ID is denormalized on slots so PostgreSQL can prevent a doctor from
-- being allocated overlapping time ranges across different branch services.
ALTER TABLE availability_slots
  ADD COLUMN IF NOT EXISTS doctor_id UUID REFERENCES doctor_profiles(id) ON DELETE SET NULL;

UPDATE availability_slots AS slots
SET doctor_id = services.doctor_id
FROM branch_services AS services
WHERE slots.branch_service_id = services.id
  AND slots.doctor_id IS NULL;

CREATE INDEX IF NOT EXISTS availability_slots_doctor_start_idx
  ON availability_slots (doctor_id, starts_at)
  WHERE doctor_id IS NOT NULL;

ALTER TABLE availability_slots
  ADD CONSTRAINT availability_slots_no_doctor_overlap
  EXCLUDE USING gist (
    doctor_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  )
  WHERE (doctor_id IS NOT NULL);

-- Atomic capacity allocation pattern, executed inside the booking transaction:
-- UPDATE availability_slots
-- SET booked_count = booked_count + 1
-- WHERE id = $1 AND status = 'OPEN' AND starts_at > NOW() AND booked_count < capacity
-- RETURNING id;
-- If no row is returned, the slot is no longer available.
