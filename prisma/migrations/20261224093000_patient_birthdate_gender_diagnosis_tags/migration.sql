-- «تاريخ الميلاد» و«وسم التشخيص»: the two facts the clinic's reports need and the platform never stored.
--
-- Both are additive and optional, so this migration changes no behaviour on its own and no existing booking, patient or
-- note is touched:
--   * a booking made before today keeps a null birth date and a null sex, and the reports count it as «غير محدد»
--     instead of guessing an age from a name;
--   * every visit note keeps its text exactly as the doctor wrote it, with no tag until he picks one;
--   * the tag list starts with the short Arabic list below, and the owner adds, renames, reorders and hides from the
--     admin panel without a deploy.

CREATE TYPE "PatientGender" AS ENUM ('MALE', 'FEMALE');

ALTER TABLE "bookings"
  ADD COLUMN "patient_birth_date" DATE,
  ADD COLUMN "patient_gender" "PatientGender";

CREATE TABLE "diagnosis_tags" (
    "id" UUID NOT NULL,
    "name_ar" VARCHAR(80) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "diagnosis_tags_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "diagnosis_tags_name_ar_key" ON "diagnosis_tags"("name_ar");
CREATE INDEX "diagnosis_tags_is_active_sort_order_idx" ON "diagnosis_tags"("is_active", "sort_order");

ALTER TABLE "visit_notes" ADD COLUMN "diagnosis_tag_id" UUID;
CREATE INDEX "visit_notes_diagnosis_tag_id_idx" ON "visit_notes"("diagnosis_tag_id");
ALTER TABLE "visit_notes"
  ADD CONSTRAINT "visit_notes_diagnosis_tag_id_fkey"
  FOREIGN KEY ("diagnosis_tag_id") REFERENCES "diagnosis_tags"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The starting list: short, general and Arabic, the way a clinic's desk talks. The owner edits it from the admin panel.
INSERT INTO "diagnosis_tags" ("id", "name_ar", "sort_order", "created_at", "updated_at") VALUES
  (gen_random_uuid(), 'برد وأنفلونزا', 10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'التهاب الحلق', 20, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'التهاب شعبي', 30, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'حساسية', 40, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'التهاب معدة', 50, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'سكر', 60, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'ضغط', 70, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'متابعة', 80, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'فحص دوري', 90, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'مغص أطفال', 100, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("name_ar") DO NOTHING;
