-- «الأسعار»: the yearly price of a package, the one-time setup fee, how many of the first clinics take the top package
-- free, and the yearly price of the two paid placements. Every column is nullable, and a null is «غير محدد» on the panel
-- and never a number nobody agreed to. Nothing here is published: «إظهار الأسعار على الموقع» stays off, so no figure
-- reaches the site until the owner turns it on.
ALTER TABLE "plan_stages" ADD COLUMN "yearly_price_egp" INTEGER;
ALTER TABLE "plan_settings" ADD COLUMN "setup_fee_egp" INTEGER;
ALTER TABLE "plan_settings" ADD COLUMN "free_pilot_clinics" INTEGER;
ALTER TABLE "homepage_settings" ADD COLUMN "featured_slot_yearly_price_egp" INTEGER;
ALTER TABLE "homepage_settings" ADD COLUMN "banner_yearly_price_egp" INTEGER;

-- The price list he decided on 2026-12-27, written once so the panel opens on real numbers instead of the old shipped
-- default. It is a guarded write, not a reset: a stage that already carries a price he typed himself keeps it, and the
-- yearly price is written only where the monthly one is the decided one, so the two figures on a card always belong to
-- the same list. The two stages that sell a package are the ones that get a number; «دعم ميعاد» carries no level and
-- stays exactly as it is.
INSERT INTO "plan_stages" ("key", "name_ar", "position", "monthly_price_egp", "yearly_price_egp", "plan", "is_trial", "is_visible", "updated_at")
VALUES
  ('START', 'بداية ميعاد', 1, 0, NULL, 'FREE', true, true, now()),
  ('SUBSCRIBER', 'مشترك ميعاد', 2, 249, 2490, 'TIER_1', false, true, now()),
  ('SUPPORT', 'دعم ميعاد', 3, 400, NULL, NULL, false, false, now()),
  ('YOURS', 'ميعادك ميعاد', 4, 449, 4490, 'TIER_2', false, false, now())
ON CONFLICT ("key") DO NOTHING;

UPDATE "plan_stages"
SET "monthly_price_egp" = 249, "yearly_price_egp" = 2490, "updated_at" = now()
WHERE "key" = 'SUBSCRIBER' AND ("monthly_price_egp" IS NULL OR "monthly_price_egp" = 200);

UPDATE "plan_stages"
SET "monthly_price_egp" = 449, "yearly_price_egp" = 4490, "updated_at" = now()
WHERE "key" = 'YOURS' AND "monthly_price_egp" IS NULL;

-- The trial is two weeks from this list (it was four), there is no setup fee — «طَبَّبَ» charges 2,500 and beating that is
-- the point — and the first three clinics take the top package free. A trial length or a pilot count he already set is
-- kept; only the shipped 28 is moved to 14. The prices switch is not touched here, on purpose.
INSERT INTO "plan_settings" ("id", "trial_days", "setup_fee_egp", "free_pilot_clinics", "show_prices_on_site", "updated_at")
VALUES ('plans', 14, 0, 3, false, now())
ON CONFLICT ("id") DO UPDATE SET
  "trial_days" = CASE WHEN plan_settings."trial_days" IS NULL OR plan_settings."trial_days" = 28 THEN 14 ELSE plan_settings."trial_days" END,
  "setup_fee_egp" = COALESCE(plan_settings."setup_fee_egp", 0),
  "free_pilot_clinics" = COALESCE(plan_settings."free_pilot_clinics", 3),
  "updated_at" = now();
