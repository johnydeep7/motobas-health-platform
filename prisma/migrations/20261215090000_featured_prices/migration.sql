-- What he asks for a paid placement. Additive and nullable: no existing row changes, and nothing renders differently
-- until a price is set. The seed below only fills a column that is still empty, so a price he has already changed is
-- never overwritten by a later deploy.
ALTER TABLE "homepage_settings" ADD COLUMN IF NOT EXISTS "featured_slot_price_egp" INTEGER;
ALTER TABLE "homepage_settings" ADD COLUMN IF NOT EXISTS "banner_price_egp" INTEGER;
ALTER TABLE "homepage_settings" ADD COLUMN IF NOT EXISTS "booking_fee_egp" INTEGER;
ALTER TABLE "homepage_settings" ADD COLUMN IF NOT EXISTS "booking_fee_cap_egp" INTEGER;
ALTER TABLE "homepage_settings" ADD COLUMN IF NOT EXISTS "free_booking_until_clinics" INTEGER;

INSERT INTO "homepage_settings" ("id", "featured_slot_price_egp", "banner_price_egp", "booking_fee_egp", "booking_fee_cap_egp", "free_booking_until_clinics", "updated_at")
VALUES ('home', 400, 600, 15, 500, 10, now())
ON CONFLICT ("id") DO UPDATE SET
  "featured_slot_price_egp" = COALESCE("homepage_settings"."featured_slot_price_egp", EXCLUDED."featured_slot_price_egp"),
  "banner_price_egp" = COALESCE("homepage_settings"."banner_price_egp", EXCLUDED."banner_price_egp"),
  "booking_fee_egp" = COALESCE("homepage_settings"."booking_fee_egp", EXCLUDED."booking_fee_egp"),
  "booking_fee_cap_egp" = COALESCE("homepage_settings"."booking_fee_cap_egp", EXCLUDED."booking_fee_cap_egp"),
  "free_booking_until_clinics" = COALESCE("homepage_settings"."free_booking_until_clinics", EXCLUDED."free_booking_until_clinics");
