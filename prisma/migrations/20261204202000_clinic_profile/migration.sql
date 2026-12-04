-- Clinic profile shown to patients: a clinic-written introduction and logo, photo links and opening hours.
ALTER TABLE "organizations" ADD COLUMN "description" VARCHAR(1200),
ADD COLUMN "logo_url" VARCHAR(500);

ALTER TABLE "branches" ADD COLUMN "photo_urls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "branch_hours" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "weekday" INTEGER NOT NULL,
    "opens_at" VARCHAR(5) NOT NULL,
    "closes_at" VARCHAR(5) NOT NULL,
    CONSTRAINT "branch_hours_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "branch_hours_branch_id_weekday_opens_at_key" ON "branch_hours"("branch_id", "weekday", "opens_at");
CREATE INDEX "branch_hours_branch_id_weekday_idx" ON "branch_hours"("branch_id", "weekday");
ALTER TABLE "branch_hours" ADD CONSTRAINT "branch_hours_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
