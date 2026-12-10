-- The two public forms, /contact and /partner, and the inbox the owner reads them in.
--
-- Additive only and safe on a live database with data in it: three new enum types and one brand new table. Nothing
-- existing is altered, and nothing reads the table until the new API code is deployed, so a deploy in either order
-- is quiet. Every write comes from a public form through the API; the panel only reads and updates status.

-- CreateEnum
CREATE TYPE "InboundMessageKind" AS ENUM ('CONTACT', 'PARTNER');

-- CreateEnum
CREATE TYPE "ContactTopic" AS ENUM ('BOOKING', 'CLINIC_ACCOUNT', 'DIRECTORY_DATA', 'PAYMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "PartnerType" AS ENUM ('CLINIC', 'LAB', 'PHARMACY', 'RADIOLOGY', 'MARKETING', 'OTHER');

-- CreateEnum
CREATE TYPE "InboundMessageStatus" AS ENUM ('NEW', 'READ', 'ANSWERED', 'CLOSED', 'SPAM');

-- CreateTable
CREATE TABLE "inbound_messages" (
    "id" UUID NOT NULL,
    "kind" "InboundMessageKind" NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "phone" VARCHAR(24) NOT NULL,
    "city" VARCHAR(80),
    "partner_type" "PartnerType",
    "topic" "ContactTopic",
    "message" VARCHAR(2000) NOT NULL,
    "status" "InboundMessageStatus" NOT NULL DEFAULT 'NEW',
    "admin_note" VARCHAR(1000),
    "spam_score" INTEGER NOT NULL DEFAULT 0,
    "spam_reason" VARCHAR(200),
    "sender_hash" VARCHAR(64),
    "read_at" TIMESTAMPTZ(3),
    "answered_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inbound_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inbound_messages_status_created_at_idx" ON "inbound_messages"("status", "created_at");

-- CreateIndex
CREATE INDEX "inbound_messages_kind_status_created_at_idx" ON "inbound_messages"("kind", "status", "created_at");

-- CreateIndex
CREATE INDEX "inbound_messages_sender_hash_created_at_idx" ON "inbound_messages"("sender_hash", "created_at");
