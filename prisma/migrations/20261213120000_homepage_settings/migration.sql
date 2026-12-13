-- The home page, written by the owner instead of in the code.
--
-- One row with a fixed id holding the two lines at the top, the search box's placeholder, the quick words under it, the
-- order of the sections with the count each one may show, and the transparency line in the footer. Every column is
-- nullable on purpose: a missing row or a cleared field reads as the defaults in the code, so the page keeps rendering
-- on a fresh database and after a rollback instead of failing because a setting was never saved.
--
-- Additive only. No existing column changes meaning, and no row needs a backfill.
CREATE TABLE "homepage_settings" (
    "id" VARCHAR(20) NOT NULL,
    "headline_ar" VARCHAR(200),
    "subline_ar" VARCHAR(400),
    "search_placeholder_ar" VARCHAR(160),
    "quick_chips" JSONB,
    "sections" JSONB,
    "trust_line_ar" VARCHAR(300),
    "ranking_note_ar" VARCHAR(400),
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "homepage_settings_pkey" PRIMARY KEY ("id")
);

-- Where the owner put a featured place among the featured ones of its own speciality. Null means he never set an
-- order, and it only means anything while the place is featured.
ALTER TABLE "directory_listings" ADD COLUMN "featured_rank" INTEGER;

-- The two prices a patient compares on an offer card. Null on either one means the card shows no price line at all,
-- because a price is a promise and the page never fills the gap with a placeholder.
ALTER TABLE "facility_offers" ADD COLUMN "price_before" DECIMAL(10,2);
ALTER TABLE "facility_offers" ADD COLUMN "price_after" DECIMAL(10,2);
