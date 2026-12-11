-- The patient's explicit agreement to the booking notice.
--
-- A booking needs no patient account, so there is no account to hang a consent on: the record belongs to the booking
-- itself. One row per booking, written in the same transaction that creates it, holding the version of the Arabic
-- notice the patient was shown, the exact text of that version, its SHA-256 and when the patient agreed. That is what
-- makes an agreement producible later without guessing what was on screen.
--
-- Most bookings in these clinics are taken on the phone. There the patient never sees the page, so reception records
-- the same agreement instead: the row then carries the channel and the staff member who took it, and the same version
-- and text of the notice they read out. Nothing personal is stored here beyond the link to the booking, so erasing a
-- booking's name and number leaves the agreement (and the appointment) in place.
CREATE TYPE "BookingConsentChannel" AS ENUM ('WEBSITE', 'PHONE');

CREATE TABLE "booking_consents" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "version" VARCHAR(40) NOT NULL,
    "text_ar" TEXT NOT NULL,
    "text_sha256" VARCHAR(64) NOT NULL,
    "channel" "BookingConsentChannel" NOT NULL DEFAULT 'WEBSITE',
    "attested_by_user_id" UUID,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_consents_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "booking_consents_booking_id_key" ON "booking_consents"("booking_id");
CREATE INDEX "booking_consents_attested_by_user_id_idx" ON "booking_consents"("attested_by_user_id");

ALTER TABLE "booking_consents" ADD CONSTRAINT "booking_consents_booking_id_fkey"
  FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "booking_consents" ADD CONSTRAINT "booking_consents_attested_by_user_id_fkey"
  FOREIGN KEY ("attested_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
