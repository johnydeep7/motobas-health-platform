-- «صفحات القانون»: which of the three legal pages the site shows.
-- A null column reads as published, so shipping this changes nothing on the live site: the three pages stay up until a
-- save turns one off.
CREATE TABLE "legal_settings" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'legal',
    "privacy" BOOLEAN,
    "terms" BOOLEAN,
    "deletion" BOOLEAN,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,
    CONSTRAINT "legal_settings_pkey" PRIMARY KEY ("id")
);
