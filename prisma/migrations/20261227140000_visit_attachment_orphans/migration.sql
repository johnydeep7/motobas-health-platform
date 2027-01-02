-- «مرفقات الزيارة»: where an object the bucket would not delete is recorded.
--
-- Additive only: two nullable columns and one index on the table this feature already owns. Nothing existing changes
-- and no row is read differently.
--
-- A removal or a withdrawal deletes the object from the private bucket. When the bucket refuses twice, the row is
-- marked here instead of the request failing: the patient's withdrawal still stands, and the leftover object is one
-- query away from being cleaned up:
--
--   SELECT id, storage_key, orphaned_at, orphaned_reason
--   FROM visit_attachments WHERE orphaned_at IS NOT NULL ORDER BY orphaned_at;

-- AlterTable
ALTER TABLE "visit_attachments" ADD COLUMN "orphaned_at" TIMESTAMPTZ(3);
ALTER TABLE "visit_attachments" ADD COLUMN "orphaned_reason" VARCHAR(60);

-- CreateIndex
CREATE INDEX "visit_attachments_orphaned_at_idx" ON "visit_attachments"("orphaned_at");
