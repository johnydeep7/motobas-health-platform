CREATE TABLE "directory_listings" (
    "id" UUID NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "kind" VARCHAR(24) NOT NULL,
    "name_ar" VARCHAR(200) NOT NULL,
    "specialty_ar" VARCHAR(120) NOT NULL,
    "village_name_ar" VARCHAR(120) NOT NULL,
    "address_text" VARCHAR(300),
    "phone" VARCHAR(40),
    "sources" JSONB NOT NULL,
    "notes" VARCHAR(600),
    "verification_status" "VerificationStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "verified_at" TIMESTAMP(3),
    "verified_by" VARCHAR(60),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "directory_listings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "directory_listings_key_key" ON "directory_listings"("key");
CREATE INDEX "directory_listings_verification_status_specialty_ar_idx" ON "directory_listings"("verification_status", "specialty_ar");
