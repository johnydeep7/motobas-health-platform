-- The owner edits how visitors reach him from the panel. One row, pre-filled with the address the site already shows,
-- so the page looks right from the first deploy and a phone number can be added later without a code change.
CREATE TABLE "site_contact_settings" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'site',
    "public_email" VARCHAR(254),
    "public_phone" VARCHAR(30),
    "whatsapp_number" VARCHAR(30),
    "extra_lines" JSONB,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,
    CONSTRAINT "site_contact_settings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "site_contact_settings" ("id", "public_email", "updated_at")
VALUES ('site', 'johanydeep779@gmail.com', CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;

-- A phone that asked for the owner's alerts. It only ever receives "a message arrived", never the message itself.
CREATE TABLE "platform_admin_device_tokens" (
    "id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "token" VARCHAR(255) NOT NULL,
    "platform" VARCHAR(20) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "platform_admin_device_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "platform_admin_device_tokens_token_key" ON "platform_admin_device_tokens"("token");
CREATE INDEX "platform_admin_device_tokens_admin_id_idx" ON "platform_admin_device_tokens"("admin_id");

ALTER TABLE "platform_admin_device_tokens" ADD CONSTRAINT "platform_admin_device_tokens_admin_id_fkey"
  FOREIGN KEY ("admin_id") REFERENCES "platform_admins"("id") ON DELETE CASCADE ON UPDATE CASCADE;
