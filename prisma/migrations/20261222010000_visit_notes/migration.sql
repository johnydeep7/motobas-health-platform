-- «سجل الزيارات»: the short note a doctor writes about one visit that happened, read back by that patient alone.
CREATE TABLE "visit_notes" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "doctor_id" UUID,
    "branch_id" UUID NOT NULL,
    "body_ar" VARCHAR(1200) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "visit_notes_pkey" PRIMARY KEY ("id")
);

-- One note per visit: a second note on the same booking is an edit, not a new row.
CREATE UNIQUE INDEX "visit_notes_booking_id_key" ON "visit_notes"("booking_id");
CREATE INDEX "visit_notes_doctor_id_updated_at_idx" ON "visit_notes"("doctor_id", "updated_at");

-- The note goes with the booking: deleting a booking (or erasing the patient's details) takes the note with it.
ALTER TABLE "visit_notes" ADD CONSTRAINT "visit_notes_booking_id_fkey"
    FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
