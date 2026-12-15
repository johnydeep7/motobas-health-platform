-- The owner's own switch for whether a place is online, kept apart from whether he has checked it.
--
-- Every place he had already hidden before this column existed carried that decision in its review status. The backfill
-- gives those rows the same answer on the new switch, so nothing that is off the site today comes back by itself when
-- the public pages start reading it. New rows start visible, which is what he asked for the places being added now.
ALTER TABLE "directory_listings" ADD COLUMN IF NOT EXISTS "is_published" BOOLEAN NOT NULL DEFAULT true;

UPDATE "directory_listings" SET "is_published" = false WHERE "verification_status" IN ('SUSPENDED', 'REJECTED');

CREATE INDEX IF NOT EXISTS "directory_listings_is_published_verification_status_specialty_ar_idx"
  ON "directory_listings" ("is_published", "verification_status", "specialty_ar");
