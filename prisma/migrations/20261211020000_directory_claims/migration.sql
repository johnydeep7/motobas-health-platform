-- A place's owner asking to take over its directory page. The request creates the same pending organisation a clinic
-- sign-up creates; this row ties that organisation to the place until a platform admin approves or rejects it.
CREATE TYPE "DirectoryClaimStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "directory_claims" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "organization_id" UUID,
    "user_id" UUID,
    "status" "DirectoryClaimStatus" NOT NULL DEFAULT 'PENDING',
    "contact_name" VARCHAR(120) NOT NULL,
    "contact_phone" VARCHAR(40),
    "contact_email" VARCHAR(254),
    "submitted_place_phone" VARCHAR(40),
    "specialty_ar" VARCHAR(120),
    "message" VARCHAR(600),
    "ip_hash" VARCHAR(64) NOT NULL DEFAULT '',
    "decided_at" TIMESTAMPTZ(3),
    "decided_by" VARCHAR(60),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "directory_claims_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "directory_claims_status_created_at_idx" ON "directory_claims"("status", "created_at");
CREATE INDEX "directory_claims_listing_id_status_idx" ON "directory_claims"("listing_id", "status");
CREATE INDEX "directory_claims_organization_id_idx" ON "directory_claims"("organization_id");

-- One open claim per place, enforced by the database itself: two people cannot claim the same page at the same moment,
-- and a second request arrives as a duplicate instead of a second organisation.
CREATE UNIQUE INDEX "directory_claims_one_pending_per_listing" ON "directory_claims"("listing_id") WHERE "status" = 'PENDING';

ALTER TABLE "directory_claims" ADD CONSTRAINT "directory_claims_listing_id_fkey"
  FOREIGN KEY ("listing_id") REFERENCES "directory_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "directory_claims" ADD CONSTRAINT "directory_claims_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "directory_claims" ADD CONSTRAINT "directory_claims_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
