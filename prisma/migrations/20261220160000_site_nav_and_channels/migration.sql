-- The header's links and the ways a visitor can reach the owner, both written in the panel instead of in the code.
-- A null reads as the defaults, so an older row and a fresh database render the same header and the same contact list.

-- His order, his labels, and which ones show: [{ id, label, enabled }] in the order they appear.
CREATE TABLE "site_nav_settings" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'nav',
    "items" JSONB,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "site_nav_settings_pkey" PRIMARY KEY ("id")
);

-- The ways to reach him, as one ordered list: [{ id, type, label, value, enabled }]. The three columns below stay as
-- they were so an older build keeps working, and a row that has never been saved in the new editor is read from them.
ALTER TABLE "site_contact_settings" ADD COLUMN "channels" JSONB;
