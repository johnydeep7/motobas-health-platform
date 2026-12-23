-- «ملفك عند ميعاد»: a device, a linked identity, and a six-digit code.
--
-- The owner settled the shape on 23 December: the patient types one phone number; a device that has been verified for
-- that number goes straight in; anything else sees one screen with three ways in — Google, an email code, a code from
-- the clinic — and that screen looks the same whether or not the number has a file.
--
-- Three tables, each with one job:
--   patient_devices     a device that has been verified, so it does not have to be verified again. Signing it out makes
--                       it ask again. The token is stored hashed; the row can name the device but cannot open it.
--   patient_identities  a Google account or an email the patient linked from inside the file. It is never created at the
--                       entry screen: an email is not a phone number, and this is the only thing that lets a new device
--                       in without a clinic.
--   patient_codes       the six digits. CLINIC is reception confirming the person in front of it on that booking, and it
--                       is the only path that can open a number for the first time. EMAIL is sent to a linked address.
--
-- Nothing here changes booking: the table is added beside the booking path, never inside it.
CREATE TABLE "patient_devices" (
  "id"           UUID NOT NULL,
  "account_id"   UUID NOT NULL,
  "token_hash"   VARCHAR(64) NOT NULL,
  "label_ar"     VARCHAR(120) NOT NULL,
  "user_agent"   VARCHAR(300),
  "verified_via" VARCHAR(20) NOT NULL,
  "created_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at"   TIMESTAMP(3) NOT NULL,
  "revoked_at"   TIMESTAMP(3),
  CONSTRAINT "patient_devices_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "patient_devices_token_hash_key" ON "patient_devices"("token_hash");
CREATE INDEX "patient_devices_account_id_revoked_at_idx" ON "patient_devices"("account_id", "revoked_at");
ALTER TABLE "patient_devices" ADD CONSTRAINT "patient_devices_account_id_fkey"
  FOREIGN KEY ("account_id") REFERENCES "patient_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "patient_identities" (
  "id"           UUID NOT NULL,
  "account_id"   UUID NOT NULL,
  "kind"         VARCHAR(10) NOT NULL,
  "value"        VARCHAR(254) NOT NULL,
  "email"        VARCHAR(254) NOT NULL,
  "created_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_used_at" TIMESTAMP(3),
  CONSTRAINT "patient_identities_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "patient_identities_kind_value_key" ON "patient_identities"("kind", "value");
CREATE INDEX "patient_identities_account_id_idx" ON "patient_identities"("account_id");
ALTER TABLE "patient_identities" ADD CONSTRAINT "patient_identities_account_id_fkey"
  FOREIGN KEY ("account_id") REFERENCES "patient_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "patient_codes" (
  "id"               UUID NOT NULL,
  "kind"             VARCHAR(10) NOT NULL,
  "phone"            VARCHAR(20) NOT NULL,
  "account_id"       UUID,
  "code_hash"        VARCHAR(64) NOT NULL,
  "email"            VARCHAR(254),
  "organization_id"  UUID,
  "branch_id"        UUID,
  "booking_id"       UUID,
  "issued_by_user_id" UUID,
  "expires_at"       TIMESTAMP(3) NOT NULL,
  "attempts"         INTEGER NOT NULL DEFAULT 0,
  "consumed_at"      TIMESTAMP(3),
  "created_at"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "patient_codes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "patient_codes_phone_kind_expires_at_idx" ON "patient_codes"("phone", "kind", "expires_at");
CREATE INDEX "patient_codes_account_id_kind_idx" ON "patient_codes"("account_id", "kind");
