-- Opening hours for directory places, added without touching existing rows: a place with no hours keeps none,
-- and every page reads that as "unknown" rather than as "closed".
ALTER TABLE "directory_listings" ADD COLUMN IF NOT EXISTS "hours_note" VARCHAR(300);

CREATE TABLE IF NOT EXISTS "directory_listing_hours" (
  "id" UUID NOT NULL,
  "listing_id" UUID NOT NULL,
  "weekday" INTEGER NOT NULL,
  "is_closed" BOOLEAN NOT NULL DEFAULT false,
  "opens_at" VARCHAR(5),
  "closes_at" VARCHAR(5),
  CONSTRAINT "directory_listing_hours_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "directory_listing_hours_weekday_check" CHECK ("weekday" BETWEEN 0 AND 6),
  CONSTRAINT "directory_listing_hours_shape_check" CHECK (
    ("is_closed" AND "opens_at" IS NULL AND "closes_at" IS NULL)
    OR (NOT "is_closed" AND "opens_at" IS NOT NULL AND "closes_at" IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS "directory_listing_hours_listing_id_weekday_opens_at_key"
  ON "directory_listing_hours"("listing_id", "weekday", "opens_at");
CREATE UNIQUE INDEX IF NOT EXISTS "directory_listing_hours_closed_day_key"
  ON "directory_listing_hours"("listing_id", "weekday") WHERE "is_closed";
CREATE INDEX IF NOT EXISTS "directory_listing_hours_listing_id_idx" ON "directory_listing_hours"("listing_id");

DO $$ BEGIN
  ALTER TABLE "directory_listing_hours" ADD CONSTRAINT "directory_listing_hours_listing_id_fkey"
    FOREIGN KEY ("listing_id") REFERENCES "directory_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
