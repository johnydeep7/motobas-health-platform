CREATE TYPE "PaymentMethod" AS ENUM ('CASH_AT_CLINIC', 'ONLINE');
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PAID', 'FAILED', 'EXPIRED', 'REFUND_DUE', 'REFUNDED');
ALTER TABLE "branch_services" ADD COLUMN "accepts_online_payment" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "bookings" ADD COLUMN "payment_method" "PaymentMethod" NOT NULL DEFAULT 'CASH_AT_CLINIC';
CREATE TABLE "payments" (
  "id" UUID NOT NULL,
  "booking_id" UUID NOT NULL,
  "provider" VARCHAR(20) NOT NULL,
  "provider_ref" VARCHAR(100),
  "amount_cents" INTEGER NOT NULL,
  "currency" VARCHAR(3) NOT NULL,
  "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "paid_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payments_amount_positive" CHECK ("amount_cents" > 0),
  CONSTRAINT "payments_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "payments_booking_id_idx" ON "payments"("booking_id");
CREATE INDEX "payments_status_expires_at_idx" ON "payments"("status", "expires_at");
CREATE UNIQUE INDEX "payments_provider_ref_key" ON "payments"("provider", "provider_ref") WHERE "provider_ref" IS NOT NULL;
