-- Which reports the clinic's own screen shows. One row, written by the owner in «تحكم الموقع». An empty list means
-- every report shows, which is what every clinic sees today, so the migration changes nothing on the live site.
CREATE TABLE "report_settings" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'reports',
    "hidden" JSONB,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "report_settings_pkey" PRIMARY KEY ("id")
);
