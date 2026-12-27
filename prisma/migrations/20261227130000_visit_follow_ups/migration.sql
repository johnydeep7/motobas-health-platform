-- «تذكير المتابعة»: a reminder the doctor puts on a finished visit, and the numbers and words behind it.
--
-- Additive only: one switch on the clinic, two new tables, one relation on the booking, no existing column changed and
-- no existing row read differently. The switch starts closed for every clinic.

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN "follow_ups_enabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "visit_follow_ups" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "doctor_id" UUID,
    "interval_days" INTEGER NOT NULL,
    "due_on" DATE NOT NULL,
    "note_ar" VARCHAR(300),
    "created_by_user_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "sent_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by_user_id" UUID,
    "cancel_reason" VARCHAR(300),

    CONSTRAINT "visit_follow_ups_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "follow_up_settings" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'follow-up',
    "default_interval_days" INTEGER,
    "min_interval_days" INTEGER,
    "max_interval_days" INTEGER,
    "title_ar" VARCHAR(120),
    "body_ar" VARCHAR(400),
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "follow_up_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "visit_follow_ups_booking_id_key" ON "visit_follow_ups"("booking_id");
CREATE INDEX "visit_follow_ups_due_on_sent_at_cancelled_at_idx" ON "visit_follow_ups"("due_on", "sent_at", "cancelled_at");
CREATE INDEX "visit_follow_ups_organization_id_due_on_idx" ON "visit_follow_ups"("organization_id", "due_on");

-- AddForeignKey
ALTER TABLE "visit_follow_ups" ADD CONSTRAINT "visit_follow_ups_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
