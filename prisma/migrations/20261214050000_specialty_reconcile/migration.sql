-- The specialities table already held rows before the taxonomy was seeded: some are real sections written by hand in the
-- panel, some are leftovers of an import. The seed left them alone by name, which left two problems on the live site:
-- a real section kept a generated key, so a link like /directory?group=dental opened an empty page; and leftover labels
-- such as a generated code were offered to a patient as sections to pick.
--
-- This reconciles the two: a row whose name is one of the town's sections takes that section's key, its words and its
-- place in the list, and a leftover that is not a section is switched off - hidden, not deleted, so nothing is lost and
-- the panel can bring it back.

UPDATE "specialties" s
SET "key" = v."key", "aliases" = v."aliases", "kind" = v."kind", "sort_order" = v."sort_order", "updated_at" = CURRENT_TIMESTAMP
FROM (VALUES
  ('dental', 'أسنان', 'SPECIALITY', ARRAY['أسنان', 'طب أسنان', 'تقويم أسنان', 'حشو وعلاج جذور', 'زراعة أسنان']::TEXT[], 10),
  ('children', 'أطفال', 'SPECIALITY', ARRAY['أطفال', 'أطفال وحديثي الولادة', 'أطفال وحديثي ولادة', 'جراحة أطفال', 'حديثي الولادة', 'طب الأطفال']::TEXT[], 20),
  ('internal', 'باطنة', 'SPECIALITY', ARRAY['باطنة', 'باطنة وقلب وحالات حرجة', 'ممارس عام', 'طب عام', 'باطنة عامة']::TEXT[], 30),
  ('obgyn', 'نساء وتوليد', 'SPECIALITY', ARRAY['نساء وتوليد', 'نساء وتوليد وخصوبة', 'نساء وتوليد وعقم وحقن مجهري', 'توليد', 'خصوبة وأطفال أنابيب']::TEXT[], 40),
  ('ortho', 'عظام', 'SPECIALITY', ARRAY['عظام', 'جراحة عظام', 'عظام ومفاصل']::TEXT[], 50),
  ('ent', 'أنف وأذن وحنجرة', 'SPECIALITY', ARRAY['أنف وأذن وحنجرة', 'أنف وأذن', 'حنجرة', 'أنف وأذن وحنجرة وتجميل الأنف']::TEXT[], 60),
  ('eyes', 'عيون', 'SPECIALITY', ARRAY['عيون', 'رمد', 'طب وجراحة العيون']::TEXT[], 70),
  ('derma', 'جلدية', 'SPECIALITY', ARRAY['جلدية', 'جلدية وتناسلية', 'جلدية وتجميل وليزر', 'جلدية وليزر']::TEXT[], 80),
  ('cardio', 'قلب وأوعية دموية', 'SPECIALITY', ARRAY['قلب', 'قلب وحالات حرجة', 'قلب وأوعية دموية', 'أوعية دموية']::TEXT[], 90),
  ('internal-gastro', 'جهاز هضمي وكبد', 'SPECIALITY', ARRAY['جهاز هضمي وكبد', 'باطنة وجهاز هضمي وكبد ومناظير', 'جهاز هضمي', 'كبد', 'مناظير الجهاز الهضمي']::TEXT[], 100),
  ('neuro', 'مخ وأعصاب', 'SPECIALITY', ARRAY['مخ وأعصاب', 'مخ وأعصاب وطب نفسي', 'أعصاب', 'مخ وأعصاب أطفال']::TEXT[], 110),
  ('psych', 'طب نفسي', 'SPECIALITY', ARRAY['طب نفسي', 'نفسي', 'صحة نفسية', 'طب نفسي وإدمان']::TEXT[], 120),
  ('rheuma', 'روماتيزم ومفاصل', 'SPECIALITY', ARRAY['روماتيزم ومفاصل', 'روماتيزم', 'مناعة وروماتيزم']::TEXT[], 130),
  ('surgery', 'جراحة عامة', 'SPECIALITY', ARRAY['جراحة عامة', 'جراحة عامة وأورام ومناظير', 'جراحة أورام الثدي والغدد', 'جراحة']::TEXT[], 140),
  ('urology', 'مسالك بولية', 'SPECIALITY', ARRAY['مسالك بولية', 'جراحة مسالك بولية', 'ذكورة ومسالك']::TEXT[], 150),
  ('chest', 'صدر وحساسية', 'SPECIALITY', ARRAY['صدر', 'صدر وحساسية', 'حساسية ومناعة', 'أمراض الصدر']::TEXT[], 160),
  ('endocrine', 'غدد صماء وسكر', 'SPECIALITY', ARRAY['غدد صماء', 'غدد صماء وسكر', 'سكر', 'سكر وغدد']::TEXT[], 170),
  ('nephro', 'كلى', 'SPECIALITY', ARRAY['كلى', 'أمراض الكلى', 'كلى وضغط']::TEXT[], 180),
  ('blood', 'أمراض الدم', 'SPECIALITY', ARRAY['أمراض الدم', 'دم', 'أورام دم']::TEXT[], 190),
  ('oncology', 'أورام', 'SPECIALITY', ARRAY['أورام', 'علاج أورام', 'أورام وكيماوي']::TEXT[], 200),
  ('vascular', 'جراحة أوعية دموية', 'SPECIALITY', ARRAY['جراحة أوعية دموية', 'جراحة أوعية', 'دعامات وأوعية']::TEXT[], 210),
  ('neurosurgery', 'جراحة مخ وأعصاب', 'SPECIALITY', ARRAY['جراحة مخ وأعصاب', 'جراحة أعصاب', 'جراحة عمود فقري']::TEXT[], 220),
  ('plastic', 'جراحة تجميل', 'SPECIALITY', ARRAY['جراحة تجميل', 'تجميل', 'تجميل وليزر']::TEXT[], 230),
  ('physio', 'علاج طبيعي', 'SPECIALITY', ARRAY['علاج طبيعي', 'علاج طبيعي وتغذية علاجية', 'علاج طبيعي وإصابات ملاعب', 'تأهيل حركي']::TEXT[], 240),
  ('nutrition', 'تغذية علاجية', 'SPECIALITY', ARRAY['تغذية علاجية', 'تغذية', 'دايت وتغذية']::TEXT[], 250),
  ('speech', 'تخاطب وتنمية مهارات', 'SPECIALITY', ARRAY['تخاطب وتنمية مهارات', 'تخاطب', 'تنمية مهارات', 'صعوبات تعلم']::TEXT[], 260),
  ('audiology', 'سمع وتوازن', 'SPECIALITY', ARRAY['سمع', 'سمع وتوازن', 'قياس سمع']::TEXT[], 270),
  ('family', 'طب الأسرة', 'SPECIALITY', ARRAY['طب الأسرة', 'أسرة', 'وحدة صحية']::TEXT[], 280),
  ('geriatrics', 'طب المسنين', 'SPECIALITY', ARRAY['طب المسنين', 'مسنين', 'شيخوخة']::TEXT[], 290),
  ('sports', 'طب رياضي', 'SPECIALITY', ARRAY['طب رياضي', 'إصابات ملاعب', 'طب رياضي وتأهيل']::TEXT[], 300),
  ('labs', 'معامل التحاليل', 'PLACE_TYPE', ARRAY['معمل تحاليل', 'تحليل طبي/معمل تحاليل', 'تحاليل طبية', 'تحاليل', 'معامل', 'معامل تحاليل']::TEXT[], 400),
  ('radiology', 'الأشعة', 'PLACE_TYPE', ARRAY['أشعة', 'مركز أشعة', 'أشعة وتصوير طبي', 'أشعة مقطعية ورنين']::TEXT[], 410),
  ('pharmacy', 'صيدليات', 'PLACE_TYPE', ARRAY['صيدلية', 'صيدليات', 'صيدلية ومستلزمات طبية']::TEXT[], 420),
  ('hospital', 'مستشفيات', 'PLACE_TYPE', ARRAY['مستشفى', 'مستشفيات', 'مركز طبي']::TEXT[], 430),
  ('optics', 'نظارات وبصريات', 'PLACE_TYPE', ARRAY['نظارات وبصريات', 'بصريات', 'نظارات']::TEXT[], 440),
  ('supplies', 'مستلزمات طبية', 'PLACE_TYPE', ARRAY['مستلزمات طبية', 'أجهزة طبية']::TEXT[], 450),
  ('homecare', 'رعاية وتمريض منزلي', 'PLACE_TYPE', ARRAY['رعاية منزلية', 'تمريض منزلي', 'رعاية وتمريض منزلي', 'حضانات منزلية']::TEXT[], 460)
) AS v("key", "name_ar", "kind", "aliases", "sort_order")
WHERE s."name_ar" = v."name_ar"
  AND s."key" <> v."key"
  AND NOT EXISTS (SELECT 1 FROM "specialties" t WHERE t."key" = v."key" AND t."id" <> s."id");

UPDATE "specialties"
SET "is_active" = false, "updated_at" = CURRENT_TIMESTAMP
WHERE "is_active" = true
  AND (
    "name_ar" ~ '-[0-9a-f]{6,}$'
    OR "name_ar" ~ '^[^ ]+ +[A-Za-z0-9]+$'
    OR "name_ar" IN ('تحاليل', 'أشعة')
  );
