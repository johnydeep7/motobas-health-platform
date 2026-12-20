ALTER TABLE "doctor_profiles"
  ADD COLUMN "public_profile_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "public_bio" VARCHAR(1500),
  ADD COLUMN "years_experience" INTEGER,
  ADD COLUMN "public_credentials" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "public_sections" JSONB NOT NULL DEFAULT '[]';

CREATE TABLE "doctor_profile_photos" (
  "doctor_id" UUID NOT NULL PRIMARY KEY REFERENCES "doctor_profiles"("id") ON DELETE CASCADE,
  "image_data" BYTEA NOT NULL,
  "mime_type" VARCHAR(32) NOT NULL,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
