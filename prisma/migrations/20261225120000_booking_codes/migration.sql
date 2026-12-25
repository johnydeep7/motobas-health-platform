-- «كود واتساب للحجز»: a six-digit code per booking that the patient sends to the clinic's WhatsApp, and the settings
-- that decide its words, its lifetime, its attempts and where it goes.
--
-- Nothing here changes behaviour on its own: the rows are only written while the owner's switch BOOKING_WHATSAPP_CODE
-- is open, and no screen reads them while it is closed. The code itself is stored as a salted hash — the digits exist
-- in the answer that created the booking and in the answer that issues a replacement, nowhere else.
CREATE TYPE "BookingCodeStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED');

CREATE TABLE "booking_codes" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "code_hash" VARCHAR(64) NOT NULL,
    "salt" VARCHAR(32) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "BookingCodeStatus" NOT NULL DEFAULT 'PENDING',
    "verified_at" TIMESTAMPTZ(3),
    "verified_by_user_id" UUID,
    "rejected_at" TIMESTAMPTZ(3),
    "rejected_by_user_id" UUID,
    "rejection_reason" VARCHAR(300),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "booking_codes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "booking_codes_booking_id_key" ON "booking_codes"("booking_id");
CREATE INDEX "booking_codes_status_expires_at_idx" ON "booking_codes"("status", "expires_at");

ALTER TABLE "booking_codes" ADD CONSTRAINT "booking_codes_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "booking_code_settings" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'booking-code',
    "message_template" VARCHAR(600),
    "ttl_minutes" INTEGER,
    "max_attempts" INTEGER,
    "receiving_phone" VARCHAR(20),
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "booking_code_settings_pkey" PRIMARY KEY ("id")
);
