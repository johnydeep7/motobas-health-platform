-- A place in the directory is a place at one address, and a branch is what the platform calls one address.
--
-- The link between a place and the facility that runs it only named the organisation. That is enough while every
-- facility has one place: the organisation has one branch, and the branch is the place. It stops being enough the
-- moment one owner runs two places (a lab with a counter in two villages, a clinic that opened a second branch): both
-- places point at the same organisation, so the public page of one shows the nearest free time of the other.
--
-- The column is nullable and nothing is required of it: a single-place facility is complete without it, and every
-- place linked before today keeps working exactly as it did.

ALTER TABLE "directory_listings" ADD COLUMN "branch_id" UUID;

ALTER TABLE "directory_listings"
  ADD CONSTRAINT "directory_listings_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "directory_listings_branch_id_idx" ON "directory_listings"("branch_id");

-- The places already linked are filled where the answer is unambiguous: the organisation has exactly one active branch,
-- so that branch is the place. Where an organisation runs several, the column stays empty and the admin names the
-- branch in the panel, which is a decision and not a guess.
UPDATE "directory_listings" AS l
SET "branch_id" = b."id"
FROM "branches" AS b
WHERE l."organization_id" = b."organization_id"
  AND l."branch_id" IS NULL
  AND b."is_active"
  AND (SELECT count(*) FROM "branches" AS other WHERE other."organization_id" = l."organization_id" AND other."is_active") = 1;
