-- The stage a clinic sits on, chosen from «المراحل والميزات». Nullable, and null reads as the stage its level maps to,
-- so every clinic that existed before this release keeps the package name it had and nothing changes on the live site.
ALTER TABLE "organizations" ADD COLUMN "plan_stage_key" VARCHAR(40);
