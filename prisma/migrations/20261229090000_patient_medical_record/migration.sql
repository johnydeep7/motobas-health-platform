-- «الملف الطبي»: the patient's own medical file, and the list of questions the owner writes in the panel.
--
-- Additive only: two new tables, one relation on the patient account, no existing column changed and no existing row
-- read differently. Nothing becomes visible on its own: the feature sits behind PATIENT_MEDICAL_RECORD, and a key with
-- no row reads as off, so a database that gets this migration keeps every screen exactly as it is.
--
-- The seven questions below are the starting list, and every one of them is the owner's from the first day: he renames
-- them, reorders them, hides them, deletes them, and adds his own. The keys are permanent because an answer is filed
-- against them, which is why they are short and English and never shown.

-- CreateTable
CREATE TABLE "medical_record_fields" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "field_key" VARCHAR(40) NOT NULL,
    "label_ar" VARCHAR(120) NOT NULL,
    "field_type" VARCHAR(20) NOT NULL,
    "options" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "help_ar" VARCHAR(300),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "medical_record_fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_medical_record_values" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL,
    "field_key" VARCHAR(40) NOT NULL,
    "value_ar" VARCHAR(1000) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_medical_record_values_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "medical_record_fields_field_key_key" ON "medical_record_fields"("field_key");

-- CreateIndex
CREATE INDEX "medical_record_fields_sort_order_idx" ON "medical_record_fields"("sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "patient_medical_record_values_account_id_field_key_key" ON "patient_medical_record_values"("account_id", "field_key");

-- CreateIndex
CREATE INDEX "patient_medical_record_values_field_key_idx" ON "patient_medical_record_values"("field_key");

-- AddForeignKey
ALTER TABLE "patient_medical_record_values" ADD CONSTRAINT "patient_medical_record_values_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "patient_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The starting questions. Re-running this migration cannot duplicate a question or overwrite one the owner edited.
INSERT INTO "medical_record_fields" ("field_key", "label_ar", "field_type", "options", "help_ar", "sort_order", "is_active", "created_at", "updated_at")
VALUES
    ('blood_type', 'فصيلة الدم', 'SELECT', ARRAY['A+','A-','B+','B-','AB+','AB-','O+','O-','مش عارف'], 'لو مش عارفها اختار «مش عارف».', 10, true, now(), now()),
    ('allergies', 'الحساسية', 'LONG_TEXT', ARRAY[]::TEXT[], 'أدوية أو أكل أو حاجة بتعملك حساسية، ورد فعلك منها.', 20, true, now(), now()),
    ('chronic_conditions', 'الأمراض المزمنة', 'LONG_TEXT', ARRAY[]::TEXT[], 'زي الضغط والسكر والربو، ومن إمتى.', 30, true, now(), now()),
    ('current_medicines', 'الأدوية الحالية', 'LONG_TEXT', ARRAY[]::TEXT[], 'الأدوية اللي بتاخدها دلوقتي وجرعتها.', 40, true, now(), now()),
    ('past_surgeries', 'العمليات السابقة', 'LONG_TEXT', ARRAY[]::TEXT[], 'أي عملية أو دخول مستشفى، وإمتى.', 50, true, now(), now()),
    ('vaccinations', 'تطعيمات الأطفال', 'LONG_TEXT', ARRAY[]::TEXT[], 'للأطفال: التطعيمات اللي خدها، واللي فاضلة.', 60, true, now(), now()),
    ('notes', 'ملاحظات تانية', 'LONG_TEXT', ARRAY[]::TEXT[], 'أي حاجة تحب الدكتور يعرفها قبل الزيارة.', 70, true, now(), now())
ON CONFLICT ("field_key") DO NOTHING;
