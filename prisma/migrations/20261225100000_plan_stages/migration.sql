-- «مراحل ميعاد»: the four packages a clinic climbs, and the one list of features each one opens.
--
-- Nothing is seeded here. A missing stage row reads as the four stages the code ships with — their names, their order,
-- their prices and which of them is the free trial — so this migration changes nothing on the live site on its own. The
-- panel writes the real rows the first time he opens «المراحل والميزات», and every later read falls back to the shipped
-- default for any field a row does not carry.
CREATE TABLE "plan_stages" (
    "key" VARCHAR(40) NOT NULL,
    "name_ar" VARCHAR(80) NOT NULL,
    "position" INTEGER NOT NULL,
    "monthly_price_egp" INTEGER,
    "plan" "ClinicPlan",
    "is_trial" BOOLEAN NOT NULL DEFAULT false,
    "is_visible" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "plan_stages_pkey" PRIMARY KEY ("key")
);

-- One row per feature. `key` is the feature switch the code already reads, so a feature and its switch are never two
-- different names for the same thing. A key that exists in the code and not here reads as the stage the code ships it
-- in, which is what makes a newly added feature appear in the list without a migration.
CREATE TABLE "plan_features" (
    "key" VARCHAR(40) NOT NULL,
    "name_ar" VARCHAR(120) NOT NULL,
    "line_ar" VARCHAR(300) NOT NULL,
    "stage_key" VARCHAR(40),
    "position" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "plan_features_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "plan_features_stage_key_idx" ON "plan_features"("stage_key");
