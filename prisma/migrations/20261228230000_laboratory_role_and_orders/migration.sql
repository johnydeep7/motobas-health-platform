-- «المعمل»: a laboratory's own role, and the work only a laboratory does — a request for a test arrives, the sample is
-- taken, the result is produced, and the patient takes it.
--
-- Additive only. One value on the role enum, one new enum, two new tables, two nullable columns on the test catalogue.
-- No existing row is read differently: every membership keeps its role, every catalogue item keeps its page, and the
-- lab that signs in tomorrow finds empty queues instead of a screen it has to fill before it can work.
--
-- Why a role and not a hidden tab: a laboratory is not a clinic whose booking screens are switched off. Its work is a
-- request that has to be answered and a result that has to be handed over, and the person doing that is not the
-- clinic's receptionist. The role is what lets a lab give a technician the queues without also handing him the
-- catalogue, the page and the team.

-- AlterEnum
ALTER TYPE "MembershipRole" ADD VALUE IF NOT EXISTS 'LABORATORY';

-- CreateEnum
CREATE TYPE "LabOrderStatus" AS ENUM ('REQUESTED', 'IN_PROGRESS', 'READY', 'DELIVERED', 'CANCELLED');

-- AlterTable
ALTER TABLE "facility_items" ADD COLUMN "sample_type" VARCHAR(20),
ADD COLUMN "turnaround_hours" INTEGER;

-- CreateTable
CREATE TABLE "lab_orders" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_name" VARCHAR(160) NOT NULL,
    "patient_phone" VARCHAR(20) NOT NULL,
    "note" VARCHAR(500),
    "status" "LabOrderStatus" NOT NULL DEFAULT 'REQUESTED',
    "source" VARCHAR(10) NOT NULL DEFAULT 'PATIENT',
    "total_price" DECIMAL(10,2),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'EGP',
    "accepted_at" TIMESTAMPTZ(3),
    "ready_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" VARCHAR(300),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lab_orders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "lab_order_items" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "facility_item_id" UUID,
    "name_ar" VARCHAR(180) NOT NULL,
    "price" DECIMAL(10,2),
    "sample_type" VARCHAR(20),
    "turnaround_hours" INTEGER,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "lab_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lab_orders_branch_id_status_created_at_idx" ON "lab_orders"("branch_id", "status", "created_at");
CREATE INDEX "lab_orders_organization_id_status_idx" ON "lab_orders"("organization_id", "status");
CREATE INDEX "lab_order_items_order_id_position_idx" ON "lab_order_items"("order_id", "position");

-- AddForeignKey
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lab_orders" ADD CONSTRAINT "lab_orders_branch_id_organization_id_fkey" FOREIGN KEY ("branch_id", "organization_id") REFERENCES "branches"("id", "organization_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lab_order_items" ADD CONSTRAINT "lab_order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "lab_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
