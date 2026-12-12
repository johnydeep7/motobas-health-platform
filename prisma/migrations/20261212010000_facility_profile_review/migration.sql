-- What a facility proposes about itself, and the owner's decision on it. A new table only: no existing row changes,
-- and nothing here is public until an approval copies it into the live tables.

-- CreateEnum
CREATE TYPE "FacilitySubmissionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "facility_submissions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "submitted_by_user_id" UUID,
    "status" "FacilitySubmissionStatus" NOT NULL DEFAULT 'PENDING',
    "payload" JSONB NOT NULL,
    "admin_payload" JSONB,
    "note" VARCHAR(600),
    "decision_reason" VARCHAR(500),
    "decided_by_admin_id" VARCHAR(60),
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "facility_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "facility_submissions_status_created_at_idx" ON "facility_submissions"("status", "created_at");

-- CreateIndex
CREATE INDEX "facility_submissions_branch_id_status_idx" ON "facility_submissions"("branch_id", "status");

-- AddForeignKey
ALTER TABLE "facility_submissions" ADD CONSTRAINT "facility_submissions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facility_submissions" ADD CONSTRAINT "facility_submissions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- The switch that makes facility edits go through this review instead of publishing straight away. Off, like every
-- other switch in 0.47: with it off the staff screens save exactly as they do today.
INSERT INTO "feature_switches" ("key", "label_ar", "description_ar", "is_enabled", "updated_at") VALUES
  ('FACILITY_REVIEW', 'مراجعة تعديلات المنشآت قبل النشر', 'لما يتفتح، أي تعديل من المنشأة على بياناتها بيتحول طلب مراجعة عندك. ما بيتنشرش حاجة غير لما توافق، وتقدر تعدّل قبل الموافقة. لو مقفول، الشاشات بتحفظ على طول زي دلوقتي.', false, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
