-- «مرفقات الزيارة» and «تذكير المتابعة»: two features that ship behind their own switch, off by default.
-- Both are additive: no existing column changes, no existing row is read differently, and with the switches closed the
-- API refuses every write and every read of these tables.

-- CreateEnum
CREATE TYPE "VisitAttachmentKind" AS ENUM ('PRESCRIPTION', 'LAB', 'RADIOLOGY', 'OTHER');
CREATE TYPE "VisitAttachmentConsentPurpose" AS ENUM ('STORE', 'SHARE');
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
    "data" BYTEA NOT NULL,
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
    "purpose" "VisitAttachmentConsentPurpose" NOT NULL,
    "version" VARCHAR(40) NOT NULL,
    "text_ar" TEXT NOT NULL,
    "text_sha256" VARCHAR(64) NOT NULL,
    "channel" "VisitAttachmentConsentChannel" NOT NULL,
    "attested_by_user_id" UUID,
    "target_organization_id" UUID,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "visit_attachment_consents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "visit_follow_ups" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "doctor_id" UUID,
    "interval_days" INTEGER NOT NULL,
    "due_on" DATE NOT NULL,
    "note_ar" VARCHAR(300),
    "created_by_user_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "sent_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by_user_id" UUID,
    "cancel_reason" VARCHAR(300),

    CONSTRAINT "visit_follow_ups_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "follow_up_settings" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'follow-up',
    "default_interval_days" INTEGER,
    "min_interval_days" INTEGER,
    "max_interval_days" INTEGER,
    "title_ar" VARCHAR(120),
    "body_ar" VARCHAR(400),
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "follow_up_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "visit_attachments_booking_id_deleted_at_created_at_idx" ON "visit_attachments"("booking_id", "deleted_at", "created_at");
CREATE INDEX "visit_attachments_organization_id_created_at_idx" ON "visit_attachments"("organization_id", "created_at");
CREATE INDEX "visit_attachment_consents_booking_id_purpose_revoked_at_idx" ON "visit_attachment_consents"("booking_id", "purpose", "revoked_at");
CREATE INDEX "visit_attachment_consents_target_organization_id_revoked_at_idx" ON "visit_attachment_consents"("target_organization_id", "revoked_at");
CREATE UNIQUE INDEX "visit_follow_ups_booking_id_key" ON "visit_follow_ups"("booking_id");
CREATE INDEX "visit_follow_ups_due_on_sent_at_cancelled_at_idx" ON "visit_follow_ups"("due_on", "sent_at", "cancelled_at");
CREATE INDEX "visit_follow_ups_organization_id_due_on_idx" ON "visit_follow_ups"("organization_id", "due_on");

-- AddForeignKey
ALTER TABLE "visit_attachments" ADD CONSTRAINT "visit_attachments_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "visit_attachments" ADD CONSTRAINT "visit_attachments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "visit_attachment_consents" ADD CONSTRAINT "visit_attachment_consents_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "visit_attachment_consents" ADD CONSTRAINT "visit_attachment_consents_target_organization_id_fkey" FOREIGN KEY ("target_organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "visit_follow_ups" ADD CONSTRAINT "visit_follow_ups_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
