-- A review the platform admin takes down. The row stays (the audit log points at it, and a wrong decision can be undone);
-- hidden_at is what every read filters on, so a hidden review leaves the doctor's page, the clinic's list, the averages
-- and the public tracking page at once.
ALTER TABLE "visit_reviews" ADD COLUMN "hidden_at" TIMESTAMPTZ(3);
ALTER TABLE "visit_reviews" ADD COLUMN "hidden_by_id" UUID;
ALTER TABLE "visit_reviews" ADD COLUMN "hidden_reason" VARCHAR(300);
CREATE INDEX "visit_reviews_hidden_at_idx" ON "visit_reviews"("hidden_at");
