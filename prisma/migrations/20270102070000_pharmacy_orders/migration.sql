-- «طلب صيدلية»: a patient asks a pharmacy for items from its catalogue, and the pharmacy works the order through
-- preparing, ready and handed over. Additive only: one enum and two new tables; no existing row is read differently.

-- CreateEnum
CREATE TYPE "PharmacyOrderStatus" AS ENUM ('REQUESTED', 'PREPARING', 'READY', 'DELIVERED', 'CANCELLED');

-- CreateTable
CREATE TABLE "pharmacy_orders" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_name" VARCHAR(160) NOT NULL,
    "patient_phone" VARCHAR(20) NOT NULL,
    "note" VARCHAR(500),
    "status" "PharmacyOrderStatus" NOT NULL DEFAULT 'REQUESTED',
    "source" VARCHAR(10) NOT NULL DEFAULT 'PATIENT',
    "total_price" DECIMAL(10,2),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'EGP',
    "prepared_at" TIMESTAMPTZ(3),
    "ready_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" VARCHAR(300),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pharmacy_orders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "pharmacy_order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "facility_item_id" UUID,
    "name_ar" VARCHAR(180) NOT NULL,
    "price" DECIMAL(10,2),
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "pharmacy_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pharmacy_orders_branch_id_status_created_at_idx" ON "pharmacy_orders"("branch_id", "status", "created_at");
CREATE INDEX "pharmacy_orders_organization_id_status_idx" ON "pharmacy_orders"("organization_id", "status");
CREATE INDEX "pharmacy_order_items_order_id_position_idx" ON "pharmacy_order_items"("order_id", "position");

-- AddForeignKey
ALTER TABLE "pharmacy_orders" ADD CONSTRAINT "pharmacy_orders_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pharmacy_orders" ADD CONSTRAINT "pharmacy_orders_branch_id_organization_id_fkey" FOREIGN KEY ("branch_id", "organization_id") REFERENCES "branches"("id", "organization_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pharmacy_order_items" ADD CONSTRAINT "pharmacy_order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "pharmacy_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
