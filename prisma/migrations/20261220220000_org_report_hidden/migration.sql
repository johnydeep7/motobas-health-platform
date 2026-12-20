-- A clinic's own switches over its reports. The owner's list stays the ceiling: a report he switched off is off for
-- every clinic, and a clinic can only hide reports he left available. Null reads as "nothing hidden by the clinic", so
-- every existing clinic keeps seeing exactly what the owner allows — no change on the live site.
ALTER TABLE "organizations" ADD COLUMN "report_hidden" JSONB;

-- The reports the owner closed for this clinic specifically, from the same panel: «يطبّق على: كل المؤسسات» writes the
-- global row, «منشأة معينة» writes this column. The clinic can hide what neither of them closed; it cannot open either.
ALTER TABLE "organizations" ADD COLUMN "report_locked" JSONB;
