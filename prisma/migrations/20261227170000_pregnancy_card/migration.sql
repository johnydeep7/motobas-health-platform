-- «كارت الحمل»: what a women's-health visit needs beyond a flat list of fields, added as three general pieces the
-- owner can use for any specialty, and then applied to the obstetrics template:
--
--   * a section that repeats — the visits of a pregnancy, or one row per twin — stored as a list under the section's
--     own stable key, so a doctor adds a row per visit instead of overwriting the last one;
--   * a field that is worked out, not typed — a due date from the last period, a gestational age — named by a rule and
--     reading one other field. Its value is never stored: it is read again from its source, so a corrected date
--     corrects every screen that shows it;
--   * the obstetrics template itself, extended with the ultrasound measurements and the two repeating sections.
--
-- Nothing here touches another specialty, and nothing changes on a doctor's screen until the owner opens the switch.

ALTER TABLE "specialty_form_sections" ADD COLUMN "section_key" VARCHAR(40) NOT NULL DEFAULT '';
UPDATE "specialty_form_sections" SET "section_key" = 's' || substr(md5("id"::text), 1, 8) WHERE length("section_key") = 0;
ALTER TABLE "specialty_form_sections" ALTER COLUMN "section_key" SET DEFAULT ('s' || substr(md5(random()::text), 1, 8));
CREATE UNIQUE INDEX "specialty_form_sections_form_id_section_key_key" ON "specialty_form_sections"("form_id", "section_key");
ALTER TABLE "specialty_form_sections" ADD COLUMN "is_repeatable" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "specialty_form_fields" ADD COLUMN "rule_key" VARCHAR(40);
ALTER TABLE "specialty_form_fields" ADD COLUMN "source_field_key" VARCHAR(40);

-- «أسابيع الحمل» was a number the doctor typed; it is now worked out from the last period above it, in the same
-- section. The answers already written under its key stay where they are.
UPDATE "specialty_form_fields" f
SET "field_type" = 'DERIVED', "rule_key" = 'GESTATIONAL_AGE_FROM_LMP', "source_field_key" = 'f1-1', "unit_ar" = NULL
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f0 ON f0."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f0."specialty_id"
WHERE f."section_id" = sec."id"
  AND (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND sec."title_ar" = 'المتابعة'
  AND f."label_ar" = 'أسابيع الحمل';

-- The due date, beside the last period it is counted from.
INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "rule_key", "source_field_key", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-6', 'موعد الولادة المتوقع', 'DERIVED', NULL, ARRAY[]::TEXT[], 'EDD_FROM_LMP', 'f1-1', 'بيتحسب من تاريخ آخر دورة', false, 60, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f0 ON f0."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f0."specialty_id"
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND sec."title_ar" = 'المتابعة'
  AND NOT EXISTS (SELECT 1 FROM "specialty_form_fields" x WHERE x."section_id" = sec."id" AND x."field_key" = 'f1-6');

-- «السونار»: the three measurements written on every ultrasound report.
INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "section_key", "is_repeatable", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f0."id", 'السونار', 'us', false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f0
JOIN "specialties" s ON s."id" = f0."specialty_id"
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND NOT EXISTS (SELECT 1 FROM "specialty_form_sections" x WHERE x."form_id" = f0."id" AND x."section_key" = 'us');

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", v."key", v."label", 'NUMBER', v."unit", ARRAY[]::TEXT[], NULL, false, v."sort", true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f0 ON f0."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f0."specialty_id"
CROSS JOIN (VALUES
  ('f3-1', 'قطر الرأس (BPD)', 'مم', 10),
  ('f3-2', 'الوزن التقديري للجنين (EFW)', 'جرام', 20),
  ('f3-3', 'نبض الجنين (FHR)', 'نبضة/دقيقة', 30)
) AS v("key", "label", "unit", "sort")
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND sec."section_key" = 'us'
  AND NOT EXISTS (SELECT 1 FROM "specialty_form_fields" x WHERE x."section_id" = sec."id" AND x."field_key" = v."key");

-- «زيارات الحمل»: one row per visit, dated, with the week it happened in and what was said. Repeats, so a pregnancy
-- keeps its whole history instead of the last visit overwriting the one before it.
INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "section_key", "is_repeatable", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f0."id", 'زيارات الحمل', 'visits', true, 40, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f0
JOIN "specialties" s ON s."id" = f0."specialty_id"
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND NOT EXISTS (SELECT 1 FROM "specialty_form_sections" x WHERE x."form_id" = f0."id" AND x."section_key" = 'visits');

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", v."key", v."label", v."type", v."unit", ARRAY[]::TEXT[], NULL, false, v."sort", true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f0 ON f0."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f0."specialty_id"
CROSS JOIN (VALUES
  ('f4-1', 'تاريخ الزيارة', 'DATE', NULL, 10),
  ('f4-2', 'أسبوع الحمل', 'NUMBER', 'أسبوع', 20),
  ('f4-3', 'ملاحظة الزيارة', 'TEXT', NULL, 30)
) AS v("key", "label", "type", "unit", "sort")
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND sec."section_key" = 'visits'
  AND NOT EXISTS (SELECT 1 FROM "specialty_form_fields" x WHERE x."section_id" = sec."id" AND x."field_key" = v."key");

-- «التوأم»: one row per fetus, each with its own measurements. On a single pregnancy the section stays empty.
INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "section_key", "is_repeatable", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f0."id", 'التوأم', 'twins', true, 50, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f0
JOIN "specialties" s ON s."id" = f0."specialty_id"
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND NOT EXISTS (SELECT 1 FROM "specialty_form_sections" x WHERE x."form_id" = f0."id" AND x."section_key" = 'twins');

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", v."key", v."label", v."type", v."unit", v."options", NULL, false, v."sort", true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f0 ON f0."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f0."specialty_id"
CROSS JOIN (VALUES
  ('f5-1', 'الجنين', 'SELECT', NULL, ARRAY['جنين أ', 'جنين ب']::TEXT[], 10),
  ('f5-2', 'الوزن التقديري', 'NUMBER', 'جرام', ARRAY[]::TEXT[], 20),
  ('f5-3', 'قطر الرأس (BPD)', 'NUMBER', 'مم', ARRAY[]::TEXT[], 30),
  ('f5-4', 'نبض الجنين', 'NUMBER', 'نبضة/دقيقة', ARRAY[]::TEXT[], 40)
) AS v("key", "label", "type", "unit", "options", "sort")
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND sec."section_key" = 'twins'
  AND NOT EXISTS (SELECT 1 FROM "specialty_form_fields" x WHERE x."section_id" = sec."id" AND x."field_key" = v."key");
