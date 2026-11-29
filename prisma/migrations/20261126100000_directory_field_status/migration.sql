ALTER TABLE "directory_listings" ADD COLUMN "field_status" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "directory_listings" ADD COLUMN "conflicts" JSONB NOT NULL DEFAULT '[]';
