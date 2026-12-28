-- «واتساب مباشر»: the clinic's own WhatsApp, opened from the site with the message already written.
--
-- No API, no account and no message credit: the buttons open a wa.me chat on the phone that pressed them. What the
-- database keeps is the number each branch answers on, whether the branch shows the buttons at all, and the words the
-- links carry — so a new village or governorate works from the panel without a deploy.
--
-- Every existing branch keeps its behaviour: the number is empty (its published mobile is used, exactly as the place
-- page already did) and the switch is on.

ALTER TABLE "branches" ADD COLUMN "whatsapp_number" VARCHAR(20);
ALTER TABLE "branches" ADD COLUMN "whatsapp_enabled" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "whatsapp_message_settings" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'whatsapp-messages',
    "templates" JSONB,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "whatsapp_message_settings_pkey" PRIMARY KEY ("id")
);
