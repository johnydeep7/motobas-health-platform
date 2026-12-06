-- The day the opening hours were last read at their published source, so the place page can show how fresh they are.
ALTER TABLE "directory_listings" ADD COLUMN IF NOT EXISTS "hours_checked_at" TIMESTAMP(3);
