-- The hourly report, at both levels: a facility's own panel and the owner's admin panel. A switch row only: the report
-- groups the bookings the platform already holds, so no table is added. Off, like every other switch.
INSERT INTO "feature_switches" ("key", "label_ar", "description_ar", "is_enabled", "updated_at") VALUES
  ('HOURLY_REPORTS', 'تقرير الحجوزات بالساعة', 'تقرير بالساعة بيجمّع الحجوزات اللي موجودة بالفعل على ساعات اليوم: للمنشأة في شاشتها، وللمنصة كلها عندك. المدة محدودة: أسبوع افتراضيًا وشهر كحد أقصى. لو مقفول، الشاشات زي ما هي.', false, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
