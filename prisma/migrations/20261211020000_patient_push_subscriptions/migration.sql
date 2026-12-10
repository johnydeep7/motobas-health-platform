-- Free patient reminders, kept where the patient already is: their browser.
--
-- A patient who allows notifications on the booking page leaves one row per browser. The two nullable instants are the
-- appointment this browser was last reminded for, so a rescheduled visit is reminded again and the same visit never
-- twice. The row belongs to the booking (which needs no patient account) and is removed with it.
CREATE TABLE "patient_push_subscriptions" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "endpoint" VARCHAR(500) NOT NULL,
    "p256dh" VARCHAR(200) NOT NULL,
    "auth" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "evening_reminded_for" TIMESTAMPTZ(3),
    "hour_reminded_for" TIMESTAMPTZ(3),

    CONSTRAINT "patient_push_subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "patient_push_subscriptions_endpoint_key" ON "patient_push_subscriptions"("endpoint");
CREATE INDEX "patient_push_subscriptions_booking_id_idx" ON "patient_push_subscriptions"("booking_id");

ALTER TABLE "patient_push_subscriptions" ADD CONSTRAINT "patient_push_subscriptions_booking_id_fkey"
  FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
