-- CreateTable
CREATE TABLE "analytics_events" (
    "id" UUID NOT NULL,
    "type" VARCHAR(20) NOT NULL,
    "source" VARCHAR(10) NOT NULL DEFAULT 'WEBSITE',
    "organization_id" UUID,
    "directory_listing_id" UUID,
    "contact_kind" VARCHAR(10),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "analytics_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "analytics_events_type_created_at_idx" ON "analytics_events"("type", "created_at");

-- CreateIndex
CREATE INDEX "analytics_events_organization_id_created_at_idx" ON "analytics_events"("organization_id", "created_at");
