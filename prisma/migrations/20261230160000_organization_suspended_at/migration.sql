-- «إمتى اتوقفت المنشأة»: the instant §11's 90-day account period counts from.
--
-- The status alone says «موقوفة» without saying since when, and updated_at moves on every edit, so neither can stand in
-- for the instant a rule counts ninety days from. The column is null on every facility that is not suspended.
ALTER TABLE "organizations" ADD COLUMN "suspended_at" TIMESTAMP(3);

-- Facilities that are suspended right now had no date recorded. updated_at is the only instant the row carries, and it
-- can only be later than the suspension (any edit since then moves it forward), so the backfill can delay an account
-- being past its period but can never make one older than it is.
UPDATE "organizations" SET "suspended_at" = "updated_at" WHERE "verification_status" = 'SUSPENDED';
