-- Shared rate-limit counters (see apps/api/src/common/rate-limit.ts): one row per bucket, written by every API
-- instance so an IP limit holds across processes and restarts on a host with no Redis.
-- IF NOT EXISTS because the API creates the same table on first use: on a host that does not run migrations during a
-- deploy the counters still work, and applying this migration afterwards is a no-op instead of a failure.
CREATE TABLE IF NOT EXISTS "rate_limit_counters" (
    "key" VARCHAR(200) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "reset_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "rate_limit_counters_pkey" PRIMARY KEY ("key")
);

CREATE INDEX IF NOT EXISTS "rate_limit_counters_reset_at_idx" ON "rate_limit_counters"("reset_at");
