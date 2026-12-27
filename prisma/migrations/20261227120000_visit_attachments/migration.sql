-- «مرفقات الزيارة»: the prescription, the lab result and the scan a clinic files against a visit.
--
-- Additive only: two switches on the clinic, two new tables, no existing column changed and no existing row read
-- differently. The switch starts closed for every clinic, so nothing about today's behaviour moves until the owner
-- opens it.
--
-- The bytes are NOT here. A visit may carry ten files of two megabytes and the free database holds half a gigabyte, so
-- the files live in a private Cloudflare R2 bucket and this table keeps the record: name, type, size, hash, who filed
-- it, and the key the API uses to fetch the object after it has decided the caller may have it.

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN "attachments_enabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateEnum
CREATE TYPE "VisitAttachmentKind" AS ENUM ('PRESCRIPTION', 'LAB', 'RADIOLOGY', 'OTHER');
CREATE TYPE "VisitAttachmentConsentChannel" AS ENUM ('STAFF_ATTESTED', 'PATIENT_PAGE');

-- CreateTable
CREATE TABLE "visit_attachments" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "kind" "VisitAttachmentKind" NOT NULL DEFAULT 'OTHER',
    "title_ar" VARCHAR(120),
    "file_name" VARCHAR(180) NOT NULL,
    "mime_type" VARCHAR(60) NOT NULL,
    "byte_size" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "storage_key" VARCHAR(220) NOT NULL,
    "uploaded_by_user_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),
    "deleted_by_user_id" UUID,
    "delete_reason" VARCHAR(300),

    CONSTRAINT "visit_attachments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "visit_attachment_consents" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "version" VARCHAR(40) NOT NULL,
    "text_ar" TEXT NOT NULL,
    "text_sha256" VARCHAR(64) NOT NULL,
    "channel" "VisitAttachmentConsentChannel" NOT NULL,
    "attested_by_user_id" UUID,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "visit_attachment_consents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "visit_attachments_booking_id_deleted_at_created_at_idx" ON "visit_attachments"("booking_id", "deleted_at", "created_at");
CREATE INDEX "visit_attachments_organization_id_created_at_idx" ON "visit_attachments"("organization_id", "created_at");
CREATE INDEX "visit_attachment_consents_booking_id_revoked_at_idx" ON "visit_attachment_consents"("booking_id", "revoked_at");

-- AddForeignKey
ALTER TABLE "visit_attachments" ADD CONSTRAINT "visit_attachments_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "visit_attachments" ADD CONSTRAINT "visit_attachments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "visit_attachment_consents" ADD CONSTRAINT "visit_attachment_consents_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
