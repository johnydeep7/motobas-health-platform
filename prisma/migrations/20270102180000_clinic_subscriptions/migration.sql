-- «سجل الاشتراك»: one row per period a clinic was put on. Record only: no payment moves.
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'GRACE', 'SUSPENDED', 'ENDED');

CREATE TABLE "clinic_subscriptions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "stage_key" VARCHAR(40) NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "grace_days" INTEGER NOT NULL DEFAULT 7,
    "grace_until" TIMESTAMPTZ(3),
    "amount_egp" INTEGER,
    "paid_at" TIMESTAMPTZ(3),
    "note_ar" VARCHAR(300),
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clinic_subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "clinic_subscriptions_organization_id_ends_at_idx" ON "clinic_subscriptions"("organization_id", "ends_at");
CREATE INDEX "clinic_subscriptions_status_ends_at_idx" ON "clinic_subscriptions"("status", "ends_at");

ALTER TABLE "clinic_subscriptions" ADD CONSTRAINT "clinic_subscriptions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
