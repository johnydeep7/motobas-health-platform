-- Second factor for the platform administrator, and the security-event log the alerting reads.
--
-- 1) platform_admins gains a TOTP secret and the counter of the last code it accepted. The counter is what makes a
--    code single use: a code read over a shoulder cannot be replayed inside its own 30-second window.
--    totp_enabled_at is NULL until the administrator has proved the authenticator app works by typing a code, so a
--    half-finished enrolment can never lock the account out.
-- 2) platform_admin_recovery_codes holds ten hashed single-use codes, issued once at enrolment.
-- 3) platform_admin_login_challenges is the half-finished sign-in between the password step and the code step.
-- 4) security_events counts failed logins, locked accounts and refused requests per route, address and minute.
--    The API creates the identical table on first use (apps/api/src/common/security-events.ts), so IF NOT EXISTS
--    makes this migration a no-op on a database that has already been serving traffic.
CREATE TABLE IF NOT EXISTS "platform_admin_recovery_codes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "admin_id" UUID NOT NULL,
    "code_hash" VARCHAR(64) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "platform_admin_recovery_codes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "platform_admin_login_challenges" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "admin_id" UUID NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "platform_admin_login_challenges_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "security_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kind" VARCHAR(40) NOT NULL,
    "route" VARCHAR(120) NOT NULL,
    "ip_hash" VARCHAR(64) NOT NULL DEFAULT '',
    "count" INTEGER NOT NULL DEFAULT 1,
    "bucket_start" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "security_events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "security_events_unique" UNIQUE ("kind", "route", "ip_hash", "bucket_start")
);

ALTER TABLE "platform_admins" ADD COLUMN IF NOT EXISTS "totp_secret" VARCHAR(64);
ALTER TABLE "platform_admins" ADD COLUMN IF NOT EXISTS "totp_enabled_at" TIMESTAMPTZ(3);
ALTER TABLE "platform_admins" ADD COLUMN IF NOT EXISTS "totp_last_counter" BIGINT;

CREATE INDEX IF NOT EXISTS "platform_admin_recovery_codes_admin_id_used_at_idx" ON "platform_admin_recovery_codes"("admin_id", "used_at");
CREATE INDEX IF NOT EXISTS "platform_admin_login_challenges_admin_id_expires_at_idx" ON "platform_admin_login_challenges"("admin_id", "expires_at");
CREATE UNIQUE INDEX IF NOT EXISTS "platform_admin_login_challenges_token_hash_key" ON "platform_admin_login_challenges"("token_hash");
CREATE INDEX IF NOT EXISTS "security_events_bucket_idx" ON "security_events"("bucket_start");
CREATE INDEX IF NOT EXISTS "security_events_kind_bucket_idx" ON "security_events"("kind", "bucket_start");

ALTER TABLE "platform_admin_recovery_codes" DROP CONSTRAINT IF EXISTS "platform_admin_recovery_codes_admin_id_fkey";
ALTER TABLE "platform_admin_recovery_codes" ADD CONSTRAINT "platform_admin_recovery_codes_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "platform_admins"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "platform_admin_login_challenges" DROP CONSTRAINT IF EXISTS "platform_admin_login_challenges_admin_id_fkey";
ALTER TABLE "platform_admin_login_challenges" ADD CONSTRAINT "platform_admin_login_challenges_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "platform_admins"("id") ON DELETE CASCADE ON UPDATE CASCADE;
