-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "OrganizationType" ADD VALUE 'PHARMACY';
ALTER TYPE "OrganizationType" ADD VALUE 'HOSPITAL';
ALTER TYPE "OrganizationType" ADD VALUE 'MEDICAL_COMPLEX';
ALTER TYPE "OrganizationType" ADD VALUE 'OPTICS';
ALTER TYPE "OrganizationType" ADD VALUE 'MEDICAL_SUPPLIES';

-- CreateTable
CREATE TABLE "branch_photos" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "mime_type" VARCHAR(40) NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branch_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facility_items" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "name_ar" VARCHAR(180) NOT NULL,
    "description" VARCHAR(600),
    "category_ar" VARCHAR(60),
    "price" DECIMAL(10,2),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'EGP',
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "facility_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "facility_offers" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "title_ar" VARCHAR(160) NOT NULL,
    "details" VARCHAR(400),
    "starts_on" DATE,
    "ends_on" DATE,
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "facility_offers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "branch_photos_branch_id_position_idx" ON "branch_photos"("branch_id", "position");

-- CreateIndex
CREATE INDEX "facility_items_branch_id_is_visible_idx" ON "facility_items"("branch_id", "is_visible");

-- CreateIndex
CREATE INDEX "facility_offers_branch_id_is_visible_idx" ON "facility_offers"("branch_id", "is_visible");

-- AddForeignKey
ALTER TABLE "branch_photos" ADD CONSTRAINT "branch_photos_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facility_items" ADD CONSTRAINT "facility_items_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facility_offers" ADD CONSTRAINT "facility_offers_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;
