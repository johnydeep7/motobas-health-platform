-- «الميعاد محجوز مؤقتًا»: a slot that just came free is kept for the front of that day's waiting list for a short window,
-- so nobody else books it before the clinic reaches them. The hold is its own row, not a second kind of booking: the
-- booking stays a normal pending request, and the row only says how long the slot is kept.

CREATE TABLE "slot_holds" (
    "id" UUID NOT NULL,
    "slot_id" UUID NOT NULL,
    "booking_id" UUID,
    "waitlist_entry_id" UUID,
    "expires_at" TIMESTAMP(3) WITH TIME ZONE NOT NULL,
    "released_at" TIMESTAMP(3) WITH TIME ZONE,
    "release_reason" VARCHAR(20),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "slot_holds_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "slot_holds_slot_id_released_at_expires_at_idx" ON "slot_holds"("slot_id", "released_at", "expires_at");
CREATE INDEX "slot_holds_booking_id_idx" ON "slot_holds"("booking_id");

ALTER TABLE "slot_holds" ADD CONSTRAINT "slot_holds_slot_id_fkey"
    FOREIGN KEY ("slot_id") REFERENCES "availability_slots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "slot_holds" ADD CONSTRAINT "slot_holds_booking_id_fkey"
    FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The time-box is enforced by the database, not by the caller: a hold must end after it starts, and inside the window
-- the product promises. No code path, no migration and no manual fix can park a slot forever.
ALTER TABLE "slot_holds"
  ADD CONSTRAINT "slot_holds_within_window"
    CHECK ("expires_at" > "created_at" AND "expires_at" <= "created_at" + INTERVAL '30 minutes'),
  ADD CONSTRAINT "slot_holds_released_after_created"
    CHECK ("released_at" IS NULL OR "released_at" >= "created_at");

-- One live hold per slot: a slot kept for one patient cannot also be kept for another. A released hold stays on the
-- table as evidence and no longer takes part.
CREATE UNIQUE INDEX "slot_holds_one_live_per_slot" ON "slot_holds"("slot_id") WHERE "released_at" IS NULL;
