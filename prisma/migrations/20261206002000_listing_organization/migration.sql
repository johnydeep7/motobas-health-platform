-- A directory place can point at the organisation that owns it. Additive and nullable: nothing is linked automatically.
ALTER TABLE "directory_listings" ADD COLUMN IF NOT EXISTS "organization_id" UUID;
CREATE INDEX IF NOT EXISTS "directory_listings_organization_id_idx" ON "directory_listings"("organization_id");
DO $$ BEGIN
  ALTER TABLE "directory_listings" ADD CONSTRAINT "directory_listings_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
