-- «مين زار» في العدّادات: بصمة مشفّرة للعنوان واسم المتصفح، عشان أي ترافيك آلي يتعرف من غير ما نسجّل العنوان نفسه.
ALTER TABLE "analytics_events" ADD COLUMN "ip_hash" VARCHAR(32);
ALTER TABLE "analytics_events" ADD COLUMN "user_agent" VARCHAR(300);

CREATE INDEX "analytics_events_ip_hash_created_at_idx" ON "analytics_events"("ip_hash", "created_at");
