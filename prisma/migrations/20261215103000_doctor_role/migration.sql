-- The doctor role, in one migration.
--
-- A booking now names the doctor the patient is booked with, taken from the service's own doctor when it is made and
-- moved by reception when the visit goes to someone else. Every existing booking takes the doctor its service already
-- had, so no clinic's history changes hands and no row is left pointing at nothing.
ALTER TABLE "bookings" ADD COLUMN "doctor_id" UUID;
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_doctor_id_fkey"
  FOREIGN KEY ("doctor_id") REFERENCES "doctor_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "bookings_doctor_id_confirmed_start_at_idx" ON "bookings"("doctor_id", "confirmed_start_at");
UPDATE "bookings" b SET "doctor_id" = s."doctor_id"
  FROM "branch_services" s WHERE s."id" = b."branch_service_id" AND b."doctor_id" IS NULL;

-- A doctor's own picture, and the one place his income basis is decided.
ALTER TABLE "doctor_profiles" ADD COLUMN "photo_url" VARCHAR(500);
ALTER TABLE "doctor_profiles" ADD COLUMN "income_basis" VARCHAR(20) NOT NULL DEFAULT 'PER_VISIT';
ALTER TABLE "doctor_profiles" ADD COLUMN "income_share_percent" INTEGER;

-- What a patient said after a visit, and the doctor's answer. One row per booking.
CREATE TABLE "visit_reviews" (
  "id" UUID NOT NULL,
  "booking_id" UUID NOT NULL,
  "doctor_id" UUID,
  "branch_id" UUID NOT NULL,
  "rating" INTEGER NOT NULL,
  "comment" VARCHAR(600),
  "patient_label" VARCHAR(120) NOT NULL,
  "reply_text" VARCHAR(600),
  "replied_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "visit_reviews_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "visit_reviews_booking_id_key" ON "visit_reviews"("booking_id");
CREATE INDEX "visit_reviews_doctor_id_created_at_idx" ON "visit_reviews"("doctor_id", "created_at");
CREATE INDEX "visit_reviews_branch_id_created_at_idx" ON "visit_reviews"("branch_id", "created_at");
ALTER TABLE "visit_reviews" ADD CONSTRAINT "visit_reviews_booking_id_fkey"
  FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "visit_reviews" ADD CONSTRAINT "visit_reviews_doctor_id_fkey"
  FOREIGN KEY ("doctor_id") REFERENCES "doctor_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
