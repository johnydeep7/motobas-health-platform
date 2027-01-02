-- «الروشتة الإلكترونية»: one prescription per visit, and the medicines on it.
--
-- Additive only: two new tables, one relation on the booking, no existing column touched and no existing row read
-- differently. Nothing becomes visible on its own: the whole feature sits behind the PRESCRIPTIONS switch, and a switch
-- with no row reads as off, so a database that gets this migration keeps every screen exactly as it is.
--
-- The prescription hangs off the booking, not off visit_notes: the note is behind VISIT_LOG and most visits have none.

-- CreateTable
CREATE TABLE "prescriptions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "booking_id" UUID NOT NULL,
    "doctor_id" UUID,
    "branch_id" UUID NOT NULL,
    "diagnosis_ar" VARCHAR(300),
    "notes_ar" VARCHAR(1200),
    "share_token" VARCHAR(48),
    "share_expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prescriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescription_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "prescription_id" UUID NOT NULL,
    "name_ar" VARCHAR(180) NOT NULL,
    "dose_ar" VARCHAR(120),
    "duration_ar" VARCHAR(120),
    "instructions_ar" VARCHAR(300),
    "position" INTEGER NOT NULL DEFAULT 0,
    "dispensed_at" TIMESTAMPTZ(3),
    "dispensed_by_membership_id" UUID,

    CONSTRAINT "prescription_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "prescriptions_booking_id_key" ON "prescriptions"("booking_id");

-- CreateIndex
CREATE UNIQUE INDEX "prescriptions_share_token_key" ON "prescriptions"("share_token");

-- CreateIndex
CREATE INDEX "prescriptions_doctor_id_updated_at_idx" ON "prescriptions"("doctor_id", "updated_at");

-- CreateIndex
CREATE INDEX "prescription_items_prescription_id_position_idx" ON "prescription_items"("prescription_id", "position");

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_prescription_id_fkey" FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
