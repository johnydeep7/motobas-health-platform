-- Announcements the platform owner writes in the admin panel, and the counters that show him whether the wording works.
--
-- Additive only, and safe on a live database with data in it:
--   * announcements is a brand new table; nothing reads it until the new API code is deployed, and the public read
--     answers with an empty list, which both clients already treat as "nothing to show".
--   * analytics_events gains one nullable column with no default, which PostgreSQL adds as metadata only: no table
--     rewrite, no lock beyond the catalogue, and every existing row keeps NULL. The existing inserts and reads are
--     untouched, and the new index is built on an empty-to-small column.

-- CreateEnum
CREATE TYPE "AnnouncementAudience" AS ENUM ('WEB', 'APP', 'BOTH');

-- CreateEnum
CREATE TYPE "AnnouncementStyle" AS ENUM ('BAR', 'MODAL');

-- CreateEnum
CREATE TYPE "AnnouncementTrigger" AS ENUM ('PAGE_LOAD', 'AFTER_BOOKING');

-- CreateTable
CREATE TABLE "announcements" (
    "id" UUID NOT NULL,
    "body_ar" VARCHAR(500) NOT NULL,
    "audience" "AnnouncementAudience" NOT NULL DEFAULT 'BOTH',
    "style" "AnnouncementStyle" NOT NULL DEFAULT 'BAR',
    "trigger" "AnnouncementTrigger" NOT NULL DEFAULT 'PAGE_LOAD',
    "button_label" VARCHAR(60),
    "button_url" VARCHAR(500),
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "dismissible" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "announcements_is_active_audience_starts_at_ends_at_idx" ON "announcements"("is_active", "audience", "starts_at", "ends_at");

-- AlterTable: one nullable column, added without a default so existing rows and existing inserts are unaffected.
ALTER TABLE "analytics_events" ADD COLUMN "detail" VARCHAR(80);

-- CreateIndex
CREATE INDEX "analytics_events_type_detail_created_at_idx" ON "analytics_events"("type", "detail", "created_at");
