CREATE TABLE "payment_accounts" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "provider" VARCHAR(20) NOT NULL,
  "public_key" VARCHAR(200) NOT NULL,
  "secret_key_enc" VARCHAR(1000) NOT NULL,
  "hmac_secret_enc" VARCHAR(1000) NOT NULL,
  "integration_ids" JSONB NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "payment_accounts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "payment_accounts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "payment_accounts_organization_id_key" ON "payment_accounts"("organization_id");
