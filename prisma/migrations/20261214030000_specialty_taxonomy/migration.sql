-- The speciality taxonomy: every medical, health and therapy section the town has, not only the ones that happen to
-- have a place in it today. Seeded once here so a fresh database and the live one hold the same list; after this the
-- admin panel owns it, so adding or renaming a section never needs a migration or a deploy.
--
-- A row that already exists is left exactly as it is (by key or by name), so running this again never overwrites an
-- edit the owner made in the panel.

ALTER TABLE "specialties" ADD COLUMN "key" VARCHAR(80) DEFAULT ('s-' || substr(md5(random()::text), 1, 8)),
ADD COLUMN "aliases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "kind" VARCHAR(20) NOT NULL DEFAULT 'SPECIALITY',
ADD COLUMN "sort_order" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- A speciality created before this migration keeps working: it gets a key of its own that nothing else uses.
UPDATE "specialties" SET "key" = 'legacy-' || replace("id"::text, '-', '') WHERE "key" IS NULL;

ALTER TABLE "specialties" ALTER COLUMN "key" SET NOT NULL;

CREATE UNIQUE INDEX "specialties_key_key" ON "specialties"("key");
CREATE INDEX "specialties_sort_order_idx" ON "specialties"("sort_order", "name_ar");

INSERT INTO "specialties" ("id", "key", "name_ar", "aliases", "kind", "sort_order", "is_active")
SELECT gen_random_uuid(), v."key", v."name_ar", v."aliases", v."kind", v."sort_order", true
FROM (VALUES
  ('dental', 'أسنان', ARRAY['أسنان', 'طب أسنان', 'تقويم أسنان', 'حشو وعلاج جذور', 'زراعة أسنان']::TEXT[], 'SPECIALITY', 10),
  ('children', 'أطفال', ARRAY['أطفال', 'أطفال وحديثي الولادة', 'أطفال وحديثي ولادة', 'جراحة أطفال', 'حديثي الولادة', 'طب الأطفال']::TEXT[], 'SPECIALITY', 20),
  ('internal', 'باطنة', ARRAY['باطنة', 'باطنة وقلب وحالات حرجة', 'ممارس عام', 'طب عام', 'باطنة عامة']::TEXT[], 'SPECIALITY', 30),
  ('obgyn', 'نساء وتوليد', ARRAY['نساء وتوليد', 'نساء وتوليد وخصوبة', 'نساء وتوليد وعقم وحقن مجهري', 'توليد', 'خصوبة وأطفال أنابيب']::TEXT[], 'SPECIALITY', 40),
  ('ortho', 'عظام', ARRAY['عظام', 'جراحة عظام', 'عظام ومفاصل']::TEXT[], 'SPECIALITY', 50),
  ('ent', 'أنف وأذن وحنجرة', ARRAY['أنف وأذن وحنجرة', 'أنف وأذن', 'حنجرة', 'أنف وأذن وحنجرة وتجميل الأنف']::TEXT[], 'SPECIALITY', 60),
  ('eyes', 'عيون', ARRAY['عيون', 'رمد', 'طب وجراحة العيون']::TEXT[], 'SPECIALITY', 70),
  ('derma', 'جلدية', ARRAY['جلدية', 'جلدية وتناسلية', 'جلدية وتجميل وليزر', 'جلدية وليزر']::TEXT[], 'SPECIALITY', 80),
  ('cardio', 'قلب وأوعية دموية', ARRAY['قلب', 'قلب وحالات حرجة', 'قلب وأوعية دموية', 'أوعية دموية']::TEXT[], 'SPECIALITY', 90),
  ('internal-gastro', 'جهاز هضمي وكبد', ARRAY['جهاز هضمي وكبد', 'باطنة وجهاز هضمي وكبد ومناظير', 'جهاز هضمي', 'كبد', 'مناظير الجهاز الهضمي']::TEXT[], 'SPECIALITY', 100),
  ('neuro', 'مخ وأعصاب', ARRAY['مخ وأعصاب', 'مخ وأعصاب وطب نفسي', 'أعصاب', 'مخ وأعصاب أطفال']::TEXT[], 'SPECIALITY', 110),
  ('psych', 'طب نفسي', ARRAY['طب نفسي', 'نفسي', 'صحة نفسية', 'طب نفسي وإدمان']::TEXT[], 'SPECIALITY', 120),
  ('rheuma', 'روماتيزم ومفاصل', ARRAY['روماتيزم ومفاصل', 'روماتيزم', 'مناعة وروماتيزم']::TEXT[], 'SPECIALITY', 130),
  ('surgery', 'جراحة عامة', ARRAY['جراحة عامة', 'جراحة عامة وأورام ومناظير', 'جراحة أورام الثدي والغدد', 'جراحة']::TEXT[], 'SPECIALITY', 140),
  ('urology', 'مسالك بولية', ARRAY['مسالك بولية', 'جراحة مسالك بولية', 'ذكورة ومسالك']::TEXT[], 'SPECIALITY', 150),
  ('chest', 'صدر وحساسية', ARRAY['صدر', 'صدر وحساسية', 'حساسية ومناعة', 'أمراض الصدر']::TEXT[], 'SPECIALITY', 160),
  ('endocrine', 'غدد صماء وسكر', ARRAY['غدد صماء', 'غدد صماء وسكر', 'سكر', 'سكر وغدد']::TEXT[], 'SPECIALITY', 170),
  ('nephro', 'كلى', ARRAY['كلى', 'أمراض الكلى', 'كلى وضغط']::TEXT[], 'SPECIALITY', 180),
  ('blood', 'أمراض الدم', ARRAY['أمراض الدم', 'دم', 'أورام دم']::TEXT[], 'SPECIALITY', 190),
  ('oncology', 'أورام', ARRAY['أورام', 'علاج أورام', 'أورام وكيماوي']::TEXT[], 'SPECIALITY', 200),
  ('vascular', 'جراحة أوعية دموية', ARRAY['جراحة أوعية دموية', 'جراحة أوعية', 'دعامات وأوعية']::TEXT[], 'SPECIALITY', 210),
  ('neurosurgery', 'جراحة مخ وأعصاب', ARRAY['جراحة مخ وأعصاب', 'جراحة أعصاب', 'جراحة عمود فقري']::TEXT[], 'SPECIALITY', 220),
  ('plastic', 'جراحة تجميل', ARRAY['جراحة تجميل', 'تجميل', 'تجميل وليزر']::TEXT[], 'SPECIALITY', 230),
  ('physio', 'علاج طبيعي', ARRAY['علاج طبيعي', 'علاج طبيعي وتغذية علاجية', 'علاج طبيعي وإصابات ملاعب', 'تأهيل حركي']::TEXT[], 'SPECIALITY', 240),
  ('nutrition', 'تغذية علاجية', ARRAY['تغذية علاجية', 'تغذية', 'دايت وتغذية']::TEXT[], 'SPECIALITY', 250),
  ('speech', 'تخاطب وتنمية مهارات', ARRAY['تخاطب وتنمية مهارات', 'تخاطب', 'تنمية مهارات', 'صعوبات تعلم']::TEXT[], 'SPECIALITY', 260),
  ('audiology', 'سمع وتوازن', ARRAY['سمع', 'سمع وتوازن', 'قياس سمع']::TEXT[], 'SPECIALITY', 270),
  ('family', 'طب الأسرة', ARRAY['طب الأسرة', 'أسرة', 'وحدة صحية']::TEXT[], 'SPECIALITY', 280),
  ('geriatrics', 'طب المسنين', ARRAY['طب المسنين', 'مسنين', 'شيخوخة']::TEXT[], 'SPECIALITY', 290),
  ('sports', 'طب رياضي', ARRAY['طب رياضي', 'إصابات ملاعب', 'طب رياضي وتأهيل']::TEXT[], 'SPECIALITY', 300),
  ('labs', 'معامل التحاليل', ARRAY['معمل تحاليل', 'تحليل طبي/معمل تحاليل', 'تحاليل طبية', 'تحاليل', 'معامل', 'معامل تحاليل']::TEXT[], 'PLACE_TYPE', 400),
  ('radiology', 'الأشعة', ARRAY['أشعة', 'مركز أشعة', 'أشعة وتصوير طبي', 'أشعة مقطعية ورنين']::TEXT[], 'PLACE_TYPE', 410),
  ('pharmacy', 'صيدليات', ARRAY['صيدلية', 'صيدليات', 'صيدلية ومستلزمات طبية']::TEXT[], 'PLACE_TYPE', 420),
  ('hospital', 'مستشفيات', ARRAY['مستشفى', 'مستشفيات', 'مركز طبي']::TEXT[], 'PLACE_TYPE', 430),
  ('optics', 'نظارات وبصريات', ARRAY['نظارات وبصريات', 'بصريات', 'نظارات']::TEXT[], 'PLACE_TYPE', 440),
  ('supplies', 'مستلزمات طبية', ARRAY['مستلزمات طبية', 'أجهزة طبية']::TEXT[], 'PLACE_TYPE', 450),
  ('homecare', 'رعاية وتمريض منزلي', ARRAY['رعاية منزلية', 'تمريض منزلي', 'رعاية وتمريض منزلي', 'حضانات منزلية']::TEXT[], 'PLACE_TYPE', 460)
) AS v("key", "name_ar", "aliases", "kind", "sort_order")
WHERE NOT EXISTS (
  SELECT 1 FROM "specialties" s WHERE s."key" = v."key" OR s."name_ar" = v."name_ar"
);
