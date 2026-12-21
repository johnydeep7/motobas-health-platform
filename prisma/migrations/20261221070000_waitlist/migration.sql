-- «قايمة الانتظار»: who is waiting for a day that is full, so a cancelled slot can go to the first of them.
CREATE TYPE "WaitlistStatus" AS ENUM ('WAITING', 'CLAIMED', 'CANCELLED');

CREATE TABLE "slot_waitlist_entries" (
    "id" UUID NOT NULL,
    "branch_service_id" UUID NOT NULL,
    "day_key" VARCHAR(10) NOT NULL,
    "patient_name" VARCHAR(120) NOT NULL,
    "patient_phone" VARCHAR(20) NOT NULL,
    "status" "WaitlistStatus" NOT NULL DEFAULT 'WAITING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimed_at" TIMESTAMP(3),
    "booking_id" UUID,
    CONSTRAINT "slot_waitlist_entries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "slot_waitlist_entries_branch_service_id_day_key_status_created_at_idx"
    ON "slot_waitlist_entries"("branch_service_id", "day_key", "status", "created_at");

ALTER TABLE "slot_waitlist_entries" ADD CONSTRAINT "slot_waitlist_entries_branch_service_id_fkey"
    FOREIGN KEY ("branch_service_id") REFERENCES "branch_services"("id") ON DELETE CASCADE ON UPDATE CASCADE;
