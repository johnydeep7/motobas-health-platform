-- The owner's phone, told the moment a booking is made.
--
-- One row per browser he switched booking alerts on in while signed in as a platform administrator. Same free Web Push
-- path as the patient reminders: the browser's own push service delivers it, so no SMS, no WhatsApp account and no
-- message credit. The row belongs to the administrator, not to a booking, and goes away with the account. The last
-- attempt is kept so the panel can say whether the phone really rang instead of only that a button was pressed.
CREATE TABLE "platform_admin_push_subscriptions" (
    "id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "endpoint" VARCHAR(500) NOT NULL,
    "p256dh" VARCHAR(200) NOT NULL,
    "auth" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_attempt_at" TIMESTAMPTZ(3),
    "last_error" VARCHAR(300),

    CONSTRAINT "platform_admin_push_subscriptions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "platform_admin_push_subscriptions_endpoint_key" ON "platform_admin_push_subscriptions"("endpoint");
CREATE INDEX "platform_admin_push_subscriptions_admin_id_idx" ON "platform_admin_push_subscriptions"("admin_id");

ALTER TABLE "platform_admin_push_subscriptions" ADD CONSTRAINT "platform_admin_push_subscriptions_admin_id_fkey"
  FOREIGN KEY ("admin_id") REFERENCES "platform_admins"("id") ON DELETE CASCADE ON UPDATE CASCADE;
