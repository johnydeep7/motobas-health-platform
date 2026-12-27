-- «نماذج التخصصات»: what a doctor's visit screen asks for, specialty by specialty, written by the owner in the panel.
--
-- Nothing here changes a screen on its own. The master switch (SPECIALTY_VISIT_FORMS) starts off, every form starts
-- off, and a form only reaches a doctor when both are on. The fifteen templates below are the starting point: they are
-- ordinary rows the owner edits, reorders, hides and deletes like any he writes himself, and a specialty with no row
-- simply has no form.
--
-- Patient data: a value a doctor saves belongs to one booking and is read back on that visit only. Deleting a field or
-- a section never deletes a saved answer — the answers live on the booking, keyed by the field's own key.

CREATE TABLE "specialty_forms" (
    "id" UUID NOT NULL,
    "specialty_id" UUID NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "specialty_forms_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "specialty_forms_specialty_id_key" ON "specialty_forms"("specialty_id");
CREATE INDEX "specialty_forms_is_enabled_sort_order_idx" ON "specialty_forms"("is_enabled", "sort_order");
ALTER TABLE "specialty_forms" ADD CONSTRAINT "specialty_forms_specialty_id_fkey" FOREIGN KEY ("specialty_id") REFERENCES "specialties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "specialty_form_sections" (
    "id" UUID NOT NULL,
    "form_id" UUID NOT NULL,
    "title_ar" VARCHAR(120) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "specialty_form_sections_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "specialty_form_sections_form_id_sort_order_idx" ON "specialty_form_sections"("form_id", "sort_order");
ALTER TABLE "specialty_form_sections" ADD CONSTRAINT "specialty_form_sections_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "specialty_forms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "specialty_form_fields" (
    "id" UUID NOT NULL,
    "section_id" UUID NOT NULL,
    "field_key" VARCHAR(40) NOT NULL,
    "label_ar" VARCHAR(120) NOT NULL,
    "field_type" VARCHAR(20) NOT NULL DEFAULT 'TEXT',
    "unit_ar" VARCHAR(30),
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "help_ar" VARCHAR(300),
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "specialty_form_fields_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "specialty_form_fields_section_id_field_key_key" ON "specialty_form_fields"("section_id", "field_key");
CREATE INDEX "specialty_form_fields_section_id_sort_order_idx" ON "specialty_form_fields"("section_id", "sort_order");
ALTER TABLE "specialty_form_fields" ADD CONSTRAINT "specialty_form_fields_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "specialty_form_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "visit_form_entries" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "specialty_id" UUID,
    "form_id" UUID,
    "answers_json" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "visit_form_entries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "visit_form_entries_booking_id_key" ON "visit_form_entries"("booking_id");
CREATE INDEX "visit_form_entries_specialty_id_idx" ON "visit_form_entries"("specialty_id");
ALTER TABLE "visit_form_entries" ADD CONSTRAINT "visit_form_entries_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "visit_form_entries" ADD CONSTRAINT "visit_form_entries_specialty_id_fkey" FOREIGN KEY ("specialty_id") REFERENCES "specialties"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "visit_form_entries" ADD CONSTRAINT "visit_form_entries_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "specialty_forms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The fifteen templates. Each one only lands when its specialty exists in this database: on a database where the
-- owner has not created «أسنان» yet, the insert simply matches no row and nothing is written.

-- أسنان
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'dental' OR s."name_ar" = 'أسنان')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'فحص الفم', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'dental' OR s."name_ar" = 'أسنان')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'فحص الفم'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'خريطة الأسنان', 'TOOTH_MAP', NULL, ARRAY['سليم', 'تسوس', 'حشو', 'عصب', 'خلع', 'تلبيس', 'متابعة']::TEXT[], 'اختار الحالة من فوق وبعدين دوس على السن', false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'dental' OR s."name_ar" = 'أسنان')
  AND sec."title_ar" = 'فحص الفم'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'نظافة الفم', 'SELECT', NULL, ARRAY['جيدة', 'متوسطة', 'سيئة']::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'dental' OR s."name_ar" = 'أسنان')
  AND sec."title_ar" = 'فحص الفم'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'نزيف اللثة', 'BOOLEAN', NULL, ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'dental' OR s."name_ar" = 'أسنان')
  AND sec."title_ar" = 'فحص الفم'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-4', 'ملاحظات الفم', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 40, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'dental' OR s."name_ar" = 'أسنان')
  AND sec."title_ar" = 'فحص الفم'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-4'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الخطة', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'dental' OR s."name_ar" = 'أسنان')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الخطة'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'الإجراء', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'dental' OR s."name_ar" = 'أسنان')
  AND sec."title_ar" = 'الخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'جلسات متبقية', 'NUMBER', 'جلسة', ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'dental' OR s."name_ar" = 'أسنان')
  AND sec."title_ar" = 'الخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-3', 'تعليمات بعد الجلسة', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'dental' OR s."name_ar" = 'أسنان')
  AND sec."title_ar" = 'الخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-3'
  );

-- أطفال
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'children' OR s."name_ar" = 'أطفال')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'القياسات', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'children' OR s."name_ar" = 'أطفال')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'القياسات'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'الوزن', 'NUMBER', 'كجم', ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'children' OR s."name_ar" = 'أطفال')
  AND sec."title_ar" = 'القياسات'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'الطول', 'NUMBER', 'سم', ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'children' OR s."name_ar" = 'أطفال')
  AND sec."title_ar" = 'القياسات'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'محيط الرأس', 'NUMBER', 'سم', ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'children' OR s."name_ar" = 'أطفال')
  AND sec."title_ar" = 'القياسات'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-4', 'الحرارة', 'NUMBER', '°م', ARRAY[]::TEXT[], NULL, false, 40, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'children' OR s."name_ar" = 'أطفال')
  AND sec."title_ar" = 'القياسات'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-4'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'التطعيمات والتغذية', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'children' OR s."name_ar" = 'أطفال')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'التطعيمات والتغذية'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'التطعيم المستحق', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'children' OR s."name_ar" = 'أطفال')
  AND sec."title_ar" = 'التطعيمات والتغذية'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'تاريخ التطعيم', 'DATE', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'children' OR s."name_ar" = 'أطفال')
  AND sec."title_ar" = 'التطعيمات والتغذية'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-3', 'الرضاعة والتغذية', 'SELECT', NULL, ARRAY['طبيعية', 'صناعية', 'مختلطة', 'أكل عادي']::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'children' OR s."name_ar" = 'أطفال')
  AND sec."title_ar" = 'التطعيمات والتغذية'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-3'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-4', 'ملاحظات النمو', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 40, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'children' OR s."name_ar" = 'أطفال')
  AND sec."title_ar" = 'التطعيمات والتغذية'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-4'
  );

-- باطنة
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'internal' OR s."name_ar" = 'باطنة')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الفحص', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal' OR s."name_ar" = 'باطنة')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الفحص'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'ضغط الدم', 'TEXT', NULL, ARRAY[]::TEXT[], 'مثال: 120/80', false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal' OR s."name_ar" = 'باطنة')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'النبض', 'NUMBER', '/دقيقة', ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal' OR s."name_ar" = 'باطنة')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'الحرارة', 'NUMBER', '°م', ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal' OR s."name_ar" = 'باطنة')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-4', 'سكر عشوائي', 'NUMBER', 'mg/dL', ARRAY[]::TEXT[], NULL, false, 40, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal' OR s."name_ar" = 'باطنة')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-4'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الشكوى والخطة', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal' OR s."name_ar" = 'باطنة')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الشكوى والخطة'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'الشكوى الرئيسية', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal' OR s."name_ar" = 'باطنة')
  AND sec."title_ar" = 'الشكوى والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'مدة الأعراض', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal' OR s."name_ar" = 'باطنة')
  AND sec."title_ar" = 'الشكوى والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-3', 'فحص البطن', 'SELECT', NULL, ARRAY['طبيعي', 'ألم', 'انتفاخ']::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal' OR s."name_ar" = 'باطنة')
  AND sec."title_ar" = 'الشكوى والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-3'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-4', 'خطة العلاج', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 40, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal' OR s."name_ar" = 'باطنة')
  AND sec."title_ar" = 'الشكوى والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-4'
  );

-- نساء وتوليد
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'المتابعة', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'المتابعة'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'آخر دورة (LMP)', 'DATE', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND sec."title_ar" = 'المتابعة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'أسابيع الحمل', 'NUMBER', 'أسبوع', ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND sec."title_ar" = 'المتابعة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'ضغط الدم', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND sec."title_ar" = 'المتابعة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-4', 'الوزن', 'NUMBER', 'كجم', ARRAY[]::TEXT[], NULL, false, 40, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND sec."title_ar" = 'المتابعة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-4'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-5', 'حركة الجنين', 'SELECT', NULL, ARRAY['طبيعية', 'قليلة', 'غير محسوسة', 'لا ينطبق']::TEXT[], NULL, false, 50, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND sec."title_ar" = 'المتابعة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-5'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'ملاحظات', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'ملاحظات'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'فحص الحوض', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND sec."title_ar" = 'ملاحظات'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'ملاحظات الحمل', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'obgyn' OR s."name_ar" = 'نساء وتوليد')
  AND sec."title_ar" = 'ملاحظات'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

-- عظام
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'ortho' OR s."name_ar" = 'عظام')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الفحص', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ortho' OR s."name_ar" = 'عظام')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الفحص'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'مكان الألم', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ortho' OR s."name_ar" = 'عظام')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'حركة المفصل', 'SELECT', NULL, ARRAY['كاملة', 'محدودة', 'مؤلمة']::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ortho' OR s."name_ar" = 'عظام')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'قوة العضلات', 'SELECT', NULL, ARRAY['طبيعية', 'ضعيفة', 'ضعيفة جدًا']::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ortho' OR s."name_ar" = 'عظام')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-4', 'تورم', 'BOOLEAN', NULL, ARRAY[]::TEXT[], NULL, false, 40, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ortho' OR s."name_ar" = 'عظام')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-4'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الأشعة والخطة', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ortho' OR s."name_ar" = 'عظام')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الأشعة والخطة'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'نوع الأشعة', 'SELECT', NULL, ARRAY['أشعة عادية', 'رنين مغناطيسي', 'مقطعية', 'موجات صوتية', 'لا يوجد']::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ortho' OR s."name_ar" = 'عظام')
  AND sec."title_ar" = 'الأشعة والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'نتيجة الأشعة', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ortho' OR s."name_ar" = 'عظام')
  AND sec."title_ar" = 'الأشعة والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-3', 'خطة العلاج', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ortho' OR s."name_ar" = 'عظام')
  AND sec."title_ar" = 'الأشعة والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-3'
  );

-- أنف وأذن وحنجرة
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'ent' OR s."name_ar" = 'أنف وأذن وحنجرة')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الفحص', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ent' OR s."name_ar" = 'أنف وأذن وحنجرة')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الفحص'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'الأذن اليمنى', 'SELECT', NULL, ARRAY['طبيعية', 'التهاب', 'انثقاب', 'شمع']::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ent' OR s."name_ar" = 'أنف وأذن وحنجرة')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'الأذن اليسرى', 'SELECT', NULL, ARRAY['طبيعية', 'التهاب', 'انثقاب', 'شمع']::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ent' OR s."name_ar" = 'أنف وأذن وحنجرة')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'الأنف', 'SELECT', NULL, ARRAY['طبيعي', 'انسداد', 'التهاب جيوب', 'حساسية']::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ent' OR s."name_ar" = 'أنف وأذن وحنجرة')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-4', 'الحلق واللوزتين', 'SELECT', NULL, ARRAY['طبيعي', 'التهاب', 'تضخم']::TEXT[], NULL, false, 40, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ent' OR s."name_ar" = 'أنف وأذن وحنجرة')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-4'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الخطة', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ent' OR s."name_ar" = 'أنف وأذن وحنجرة')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الخطة'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'السمع', 'SELECT', NULL, ARRAY['طبيعي', 'ضعف بسيط', 'ضعف واضح']::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ent' OR s."name_ar" = 'أنف وأذن وحنجرة')
  AND sec."title_ar" = 'الخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'العلاج', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ent' OR s."name_ar" = 'أنف وأذن وحنجرة')
  AND sec."title_ar" = 'الخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-3', 'متابعة بعد', 'NUMBER', 'يوم', ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'ent' OR s."name_ar" = 'أنف وأذن وحنجرة')
  AND sec."title_ar" = 'الخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-3'
  );

-- جلدية
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'derma' OR s."name_ar" = 'جلدية')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الوصف', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'derma' OR s."name_ar" = 'جلدية')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الوصف'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'المنطقة المصابة', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'derma' OR s."name_ar" = 'جلدية')
  AND sec."title_ar" = 'الوصف'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'وصف الجلد', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'derma' OR s."name_ar" = 'جلدية')
  AND sec."title_ar" = 'الوصف'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'مدة المشكلة', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'derma' OR s."name_ar" = 'جلدية')
  AND sec."title_ar" = 'الوصف'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-4', 'حكة', 'BOOLEAN', NULL, ARRAY[]::TEXT[], NULL, false, 40, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'derma' OR s."name_ar" = 'جلدية')
  AND sec."title_ar" = 'الوصف'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-4'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الخطة', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'derma' OR s."name_ar" = 'جلدية')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الخطة'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'العلاج الموضعي', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'derma' OR s."name_ar" = 'جلدية')
  AND sec."title_ar" = 'الخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'العلاج بالفم', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'derma' OR s."name_ar" = 'جلدية')
  AND sec."title_ar" = 'الخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

-- قلب وأوعية دموية
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'cardio' OR s."name_ar" = 'قلب وأوعية دموية')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الفحص', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'cardio' OR s."name_ar" = 'قلب وأوعية دموية')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الفحص'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'ضغط الدم', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'cardio' OR s."name_ar" = 'قلب وأوعية دموية')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'النبض', 'NUMBER', '/دقيقة', ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'cardio' OR s."name_ar" = 'قلب وأوعية دموية')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'رسم القلب (ECG)', 'SELECT', NULL, ARRAY['طبيعي', 'تغيرات', 'لم يُعمل']::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'cardio' OR s."name_ar" = 'قلب وأوعية دموية')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-4', 'تورم القدمين', 'BOOLEAN', NULL, ARRAY[]::TEXT[], NULL, false, 40, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'cardio' OR s."name_ar" = 'قلب وأوعية دموية')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-4'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الأدوية والخطة', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'cardio' OR s."name_ar" = 'قلب وأوعية دموية')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الأدوية والخطة'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'الأدوية الحالية', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'cardio' OR s."name_ar" = 'قلب وأوعية دموية')
  AND sec."title_ar" = 'الأدوية والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'خطة العلاج', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'cardio' OR s."name_ar" = 'قلب وأوعية دموية')
  AND sec."title_ar" = 'الأدوية والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

-- جهاز هضمي وكبد
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'internal-gastro' OR s."name_ar" = 'جهاز هضمي وكبد')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الشكوى', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal-gastro' OR s."name_ar" = 'جهاز هضمي وكبد')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الشكوى'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'الأعراض', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal-gastro' OR s."name_ar" = 'جهاز هضمي وكبد')
  AND sec."title_ar" = 'الشكوى'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'مدة الأعراض', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal-gastro' OR s."name_ar" = 'جهاز هضمي وكبد')
  AND sec."title_ar" = 'الشكوى'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'فحص البطن', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal-gastro' OR s."name_ar" = 'جهاز هضمي وكبد')
  AND sec."title_ar" = 'الشكوى'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الفحوص والخطة', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal-gastro' OR s."name_ar" = 'جهاز هضمي وكبد')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الفحوص والخطة'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'إنزيمات الكبد', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal-gastro' OR s."name_ar" = 'جهاز هضمي وكبد')
  AND sec."title_ar" = 'الفحوص والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'الموجات الصوتية', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal-gastro' OR s."name_ar" = 'جهاز هضمي وكبد')
  AND sec."title_ar" = 'الفحوص والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-3', 'خطة العلاج', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'internal-gastro' OR s."name_ar" = 'جهاز هضمي وكبد')
  AND sec."title_ar" = 'الفحوص والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-3'
  );

-- مخ وأعصاب
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'neuro' OR s."name_ar" = 'مخ وأعصاب')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الفحص العصبي', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'neuro' OR s."name_ar" = 'مخ وأعصاب')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الفحص العصبي'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'الوعي', 'SELECT', NULL, ARRAY['واعٍ', 'مشوش', 'نعسان']::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'neuro' OR s."name_ar" = 'مخ وأعصاب')
  AND sec."title_ar" = 'الفحص العصبي'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'قوة الأطراف', 'SELECT', NULL, ARRAY['طبيعية', 'ضعف بسيط', 'ضعف واضح']::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'neuro' OR s."name_ar" = 'مخ وأعصاب')
  AND sec."title_ar" = 'الفحص العصبي'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'ردود الفعل', 'SELECT', NULL, ARRAY['طبيعية', 'زائدة', 'ضعيفة']::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'neuro' OR s."name_ar" = 'مخ وأعصاب')
  AND sec."title_ar" = 'الفحص العصبي'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-4', 'صداع', 'BOOLEAN', NULL, ARRAY[]::TEXT[], NULL, false, 40, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'neuro' OR s."name_ar" = 'مخ وأعصاب')
  AND sec."title_ar" = 'الفحص العصبي'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-4'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الخطة', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'neuro' OR s."name_ar" = 'مخ وأعصاب')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الخطة'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'التشخيص المبدئي', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'neuro' OR s."name_ar" = 'مخ وأعصاب')
  AND sec."title_ar" = 'الخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'أشعة مقطعية أو رنين', 'BOOLEAN', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'neuro' OR s."name_ar" = 'مخ وأعصاب')
  AND sec."title_ar" = 'الخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-3', 'العلاج', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'neuro' OR s."name_ar" = 'مخ وأعصاب')
  AND sec."title_ar" = 'الخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-3'
  );

-- روماتيزم ومفاصل
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'rheuma' OR s."name_ar" = 'روماتيزم ومفاصل')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الفحص', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'rheuma' OR s."name_ar" = 'روماتيزم ومفاصل')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الفحص'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'المفاصل المصابة', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'rheuma' OR s."name_ar" = 'روماتيزم ومفاصل')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'تيبس صباحي', 'NUMBER', 'دقيقة', ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'rheuma' OR s."name_ar" = 'روماتيزم ومفاصل')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'شدة الألم', 'NUMBER', 'من ١٠', ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'rheuma' OR s."name_ar" = 'روماتيزم ومفاصل')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-4', 'تورم', 'BOOLEAN', NULL, ARRAY[]::TEXT[], NULL, false, 40, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'rheuma' OR s."name_ar" = 'روماتيزم ومفاصل')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-4'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'التحاليل والخطة', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'rheuma' OR s."name_ar" = 'روماتيزم ومفاصل')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'التحاليل والخطة'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'عامل الروماتويد', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'rheuma' OR s."name_ar" = 'روماتيزم ومفاصل')
  AND sec."title_ar" = 'التحاليل والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'CRP', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'rheuma' OR s."name_ar" = 'روماتيزم ومفاصل')
  AND sec."title_ar" = 'التحاليل والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-3', 'خطة العلاج', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'rheuma' OR s."name_ar" = 'روماتيزم ومفاصل')
  AND sec."title_ar" = 'التحاليل والخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-3'
  );

-- جراحة عامة
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'surgery' OR s."name_ar" = 'جراحة عامة')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'التقييم', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'surgery' OR s."name_ar" = 'جراحة عامة')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'التقييم'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'الشكوى', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'surgery' OR s."name_ar" = 'جراحة عامة')
  AND sec."title_ar" = 'التقييم'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'فحص الجرح', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'surgery' OR s."name_ar" = 'جراحة عامة')
  AND sec."title_ar" = 'التقييم'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'علامات التهاب', 'BOOLEAN', NULL, ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'surgery' OR s."name_ar" = 'جراحة عامة')
  AND sec."title_ar" = 'التقييم'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الخطة', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'surgery' OR s."name_ar" = 'جراحة عامة')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الخطة'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'الإجراء', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'surgery' OR s."name_ar" = 'جراحة عامة')
  AND sec."title_ar" = 'الخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'موعد العملية', 'DATE', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'surgery' OR s."name_ar" = 'جراحة عامة')
  AND sec."title_ar" = 'الخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-3', 'تعليمات بعد العملية', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'surgery' OR s."name_ar" = 'جراحة عامة')
  AND sec."title_ar" = 'الخطة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-3'
  );

-- علاج طبيعي
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'physio' OR s."name_ar" = 'علاج طبيعي')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'التقييم', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'physio' OR s."name_ar" = 'علاج طبيعي')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'التقييم'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'مدى الحركة', 'NUMBER', 'درجة', ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'physio' OR s."name_ar" = 'علاج طبيعي')
  AND sec."title_ar" = 'التقييم'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'قوة العضلات', 'SELECT', NULL, ARRAY['طبيعية', 'ضعيفة', 'ضعيفة جدًا']::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'physio' OR s."name_ar" = 'علاج طبيعي')
  AND sec."title_ar" = 'التقييم'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'شدة الألم', 'NUMBER', 'من ١٠', ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'physio' OR s."name_ar" = 'علاج طبيعي')
  AND sec."title_ar" = 'التقييم'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الجلسة', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'physio' OR s."name_ar" = 'علاج طبيعي')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الجلسة'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'نوع الجلسة', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'physio' OR s."name_ar" = 'علاج طبيعي')
  AND sec."title_ar" = 'الجلسة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'عدد الجلسات المقررة', 'NUMBER', 'جلسة', ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'physio' OR s."name_ar" = 'علاج طبيعي')
  AND sec."title_ar" = 'الجلسة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-3', 'تمارين منزلية', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'physio' OR s."name_ar" = 'علاج طبيعي')
  AND sec."title_ar" = 'الجلسة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-3'
  );

-- تخاطب وتنمية مهارات
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'speech' OR s."name_ar" = 'تخاطب وتنمية مهارات')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'التقييم', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'speech' OR s."name_ar" = 'تخاطب وتنمية مهارات')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'التقييم'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'مستوى الكلام', 'SELECT', NULL, ARRAY['مناسب للسن', 'متأخر بسيط', 'متأخر واضح']::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'speech' OR s."name_ar" = 'تخاطب وتنمية مهارات')
  AND sec."title_ar" = 'التقييم'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'عدد الكلمات', 'NUMBER', 'كلمة', ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'speech' OR s."name_ar" = 'تخاطب وتنمية مهارات')
  AND sec."title_ar" = 'التقييم'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'الفهم', 'SELECT', NULL, ARRAY['جيد', 'جزئي', 'ضعيف']::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'speech' OR s."name_ar" = 'تخاطب وتنمية مهارات')
  AND sec."title_ar" = 'التقييم'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الجلسة', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'speech' OR s."name_ar" = 'تخاطب وتنمية مهارات')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الجلسة'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'هدف الجلسة', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'speech' OR s."name_ar" = 'تخاطب وتنمية مهارات')
  AND sec."title_ar" = 'الجلسة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'خطة الجلسة', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'speech' OR s."name_ar" = 'تخاطب وتنمية مهارات')
  AND sec."title_ar" = 'الجلسة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-3', 'واجب منزلي', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'speech' OR s."name_ar" = 'تخاطب وتنمية مهارات')
  AND sec."title_ar" = 'الجلسة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-3'
  );

-- طب الأسرة
INSERT INTO "specialty_forms" ("id", "specialty_id", "is_enabled", "sort_order", "created_at", "updated_at")
SELECT gen_random_uuid(), s."id", false, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialties" s
WHERE (s."key" = 'family' OR s."name_ar" = 'طب الأسرة')
  AND NOT EXISTS (SELECT 1 FROM "specialty_forms" f WHERE f."specialty_id" = s."id");

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'الفحص', 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'family' OR s."name_ar" = 'طب الأسرة')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'الفحص'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-1', 'ضغط الدم', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'family' OR s."name_ar" = 'طب الأسرة')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-2', 'الوزن', 'NUMBER', 'كجم', ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'family' OR s."name_ar" = 'طب الأسرة')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-3', 'الطول', 'NUMBER', 'سم', ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'family' OR s."name_ar" = 'طب الأسرة')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-3'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-4', 'الحرارة', 'NUMBER', '°م', ARRAY[]::TEXT[], NULL, false, 40, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'family' OR s."name_ar" = 'طب الأسرة')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-4'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f1-5', 'سكر صائم', 'NUMBER', 'mg/dL', ARRAY[]::TEXT[], NULL, false, 50, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'family' OR s."name_ar" = 'طب الأسرة')
  AND sec."title_ar" = 'الفحص'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f1-5'
  );

INSERT INTO "specialty_form_sections" ("id", "form_id", "title_ar", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), f."id", 'المتابعة', 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_forms" f
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'family' OR s."name_ar" = 'طب الأسرة')
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_sections" x
    WHERE x."form_id" = f."id" AND x."title_ar" = 'المتابعة'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-1', 'الشكوى', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 10, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'family' OR s."name_ar" = 'طب الأسرة')
  AND sec."title_ar" = 'المتابعة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-1'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-2', 'الأمراض المزمنة', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 20, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'family' OR s."name_ar" = 'طب الأسرة')
  AND sec."title_ar" = 'المتابعة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-2'
  );

INSERT INTO "specialty_form_fields" ("id", "section_id", "field_key", "label_ar", "field_type", "unit_ar", "options", "help_ar", "is_required", "sort_order", "is_active", "created_at", "updated_at")
SELECT gen_random_uuid(), sec."id", 'f2-3', 'خطة المتابعة', 'TEXT', NULL, ARRAY[]::TEXT[], NULL, false, 30, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "specialty_form_sections" sec
JOIN "specialty_forms" f ON f."id" = sec."form_id"
JOIN "specialties" s ON s."id" = f."specialty_id"
WHERE (s."key" = 'family' OR s."name_ar" = 'طب الأسرة')
  AND sec."title_ar" = 'المتابعة'
  AND NOT EXISTS (
    SELECT 1 FROM "specialty_form_fields" ff WHERE ff."section_id" = sec."id" AND ff."field_key" = 'f2-3'
  );

