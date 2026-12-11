-- The funnel and its channel tag: which step a visitor reached, and where they arrived from.
-- Additive only: one nullable column and one index. Existing counters keep working untouched.
ALTER TABLE "analytics_events" ADD COLUMN "channel" VARCHAR(20);

CREATE INDEX "analytics_events_type_channel_created_at_idx" ON "analytics_events"("type", "channel", "created_at");
