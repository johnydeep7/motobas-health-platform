-- «قايمة الانتظار» بقت عرض: المريض اللي في الدور بيوصله إشعار على المتصفح إن ميعاد فتح، وعنده مدة قصيرة ياخده،
-- ولو ماخدوش الميعاد بيروح للي بعده. الجدول الجديد هو سجل العرض الواحد، والقديم فضل زي ما هو مع حالات أكتر.

-- حالات أكتر للصف في الدور: اتعرض عليه، وفاتت مدته.
ALTER TYPE "WaitlistStatus" ADD VALUE IF NOT EXISTS 'OFFERED';
ALTER TYPE "WaitlistStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';

-- الطبيب اللي المريض طلبه (اختياري)، والسر بتاع صفحته، ووقت آخر عرض.
ALTER TABLE "slot_waitlist_entries"
  ADD COLUMN "doctor_id" UUID,
  ADD COLUMN "token_hash" VARCHAR(255),
  ADD COLUMN "token_expires_at" TIMESTAMP(3) WITH TIME ZONE,
  ADD COLUMN "offered_at" TIMESTAMP(3) WITH TIME ZONE;

CREATE INDEX "slot_waitlist_entries_doctor_id_idx" ON "slot_waitlist_entries"("doctor_id");

ALTER TABLE "slot_waitlist_entries" ADD CONSTRAINT "slot_waitlist_entries_doctor_id_fkey"
  FOREIGN KEY ("doctor_id") REFERENCES "doctor_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- العرض نفسه.
CREATE TYPE "WaitlistOfferStatus" AS ENUM ('SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'SUPERSEDED');

CREATE TABLE "waitlist_offers" (
    "id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,
    "slot_id" UUID NOT NULL,
    "booking_id" UUID,
    "token_hash" VARCHAR(255) NOT NULL,
    "status" "WaitlistOfferStatus" NOT NULL DEFAULT 'SENT',
    "expires_at" TIMESTAMP(3) WITH TIME ZONE NOT NULL,
    "notified_at" TIMESTAMP(3) WITH TIME ZONE,
    "responded_at" TIMESTAMP(3) WITH TIME ZONE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "waitlist_offers_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "waitlist_offers_slot_id_status_idx" ON "waitlist_offers"("slot_id", "status");
CREATE INDEX "waitlist_offers_entry_id_idx" ON "waitlist_offers"("entry_id");
CREATE INDEX "waitlist_offers_status_expires_at_idx" ON "waitlist_offers"("status", "expires_at");

ALTER TABLE "waitlist_offers" ADD CONSTRAINT "waitlist_offers_entry_id_fkey"
  FOREIGN KEY ("entry_id") REFERENCES "slot_waitlist_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "waitlist_offers" ADD CONSTRAINT "waitlist_offers_slot_id_fkey"
  FOREIGN KEY ("slot_id") REFERENCES "availability_slots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The database keeps the offer inside the window the product promises, the same way it keeps a hold inside it.
ALTER TABLE "waitlist_offers"
  ADD CONSTRAINT "waitlist_offers_expires_after_created" CHECK ("expires_at" > "created_at");

-- إعدادات القايمة: المفتاح، وعدد اللي بيوصلهم الإشعار مع بعض، وكلام الإشعار.
CREATE TABLE "waitlist_settings" (
    "id" VARCHAR(20) NOT NULL,
    "enabled" BOOLEAN,
    "notify_count" INTEGER,
    "push_title_ar" VARCHAR(120),
    "push_body_ar" VARCHAR(300),
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,
    CONSTRAINT "waitlist_settings_pkey" PRIMARY KEY ("id")
);

-- نفس جدول إشعارات المتصفح بيخدم الاتنين: الحجز، والدور في القايمة. الصف بيخص واحد منهم بالظبط.
ALTER TABLE "patient_push_subscriptions"
  ALTER COLUMN "booking_id" DROP NOT NULL,
  ADD COLUMN "waitlist_entry_id" UUID;

CREATE INDEX "patient_push_subscriptions_waitlist_entry_id_idx" ON "patient_push_subscriptions"("waitlist_entry_id");

ALTER TABLE "patient_push_subscriptions" ADD CONSTRAINT "patient_push_subscriptions_waitlist_entry_id_fkey"
  FOREIGN KEY ("waitlist_entry_id") REFERENCES "slot_waitlist_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "patient_push_subscriptions"
  ADD CONSTRAINT "patient_push_subscriptions_one_owner"
    CHECK (("booking_id" IS NOT NULL AND "waitlist_entry_id" IS NULL) OR ("booking_id" IS NULL AND "waitlist_entry_id" IS NOT NULL));
