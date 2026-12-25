-- «خطط العيادة»: the trial length, whether the prices may show on the site, and one row per level carrying its Arabic
-- name, its lines and its monthly price.
--
-- Nothing is seeded. A missing row reads as the values the code ships with — 28 days, prices hidden, the three names the
-- panel already used, and no price at all — so this migration changes no behaviour on the live site.
CREATE TABLE "plan_settings" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'plans',
    "trial_days" INTEGER,
    "show_prices_on_site" BOOLEAN,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "plan_settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "clinic_plan_settings" (
    "plan" "ClinicPlan" NOT NULL,
    "name_ar" VARCHAR(80),
    "features_ar" VARCHAR(600),
    "monthly_price_egp" INTEGER,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "clinic_plan_settings_pkey" PRIMARY KEY ("plan")
);
