-- The speciality layer over the directory. A switch row only: the layer groups the specialities the places already
-- carry, so no table and no taxonomy is added. Off, like every other switch: the directory keeps its plain filter.
INSERT INTO "feature_switches" ("key", "label_ar", "description_ar", "is_enabled", "updated_at") VALUES
  ('SPECIALTY_BROWSE', 'التصفح والتنسيق حسب التخصص', 'الدليل بيتجمّع في تخصصات واضحة («أطفال»، «أسنان»، «تحاليل»...) من التخصصات اللي الأماكن مسجّلة بيها، وكل تخصص ليه ترتيب مفهوم: المثبت الأول، وبعده اللي ينفع تحجز فيه، وبعده المفتوح دلوقتي. لو مقفول، الدليل زي ما هو.', false, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
