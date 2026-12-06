-- A window that ends after midnight is stored explicitly, not guessed from a closing time that looks earlier.
ALTER TABLE "directory_listing_hours" ADD COLUMN IF NOT EXISTS "ends_next_day" BOOLEAN NOT NULL DEFAULT false;

-- The rows already loaded from published hours: their closing time is before their opening time, so they run past midnight.
UPDATE "directory_listing_hours" SET "ends_next_day" = true WHERE "is_closed" = false AND "closes_at" <= "opens_at";

ALTER TABLE "directory_listing_hours" DROP CONSTRAINT IF EXISTS "directory_listing_hours_shape_check";
ALTER TABLE "directory_listing_hours" ADD CONSTRAINT "directory_listing_hours_shape_check" CHECK (
  ("is_closed" AND "opens_at" IS NULL AND "closes_at" IS NULL)
  OR (NOT "is_closed" AND "opens_at" IS NOT NULL AND "closes_at" IS NOT NULL AND (
    ("ends_next_day" AND "closes_at" <= "opens_at") OR (NOT "ends_next_day" AND "closes_at" > "opens_at")
  ))
);
