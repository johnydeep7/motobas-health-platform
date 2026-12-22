-- «حساب المريض»: a temporary password a clinic hands over at its desk is scoped to that clinic.
--
-- The promise the feature makes is that each clinic sees only what it wrote, and the patient sees everything. A desk
-- that issues a temporary password therefore knows a working password, and without this it could sign in as the patient
-- and read every clinic's notes. So the account remembers which clinic issued the temporary one: while the account runs
-- on it the record is that clinic's visits only, and the cross-clinic file opens when the patient chooses a password of
-- their own, which nobody at a clinic has seen.
ALTER TABLE "patient_accounts"
  ADD COLUMN "temp_password_issued_at" TIMESTAMP(3),
  ADD COLUMN "temp_password_issued_by_user_id" UUID,
  ADD COLUMN "temp_password_issued_branch_id" UUID,
  ADD COLUMN "temp_password_issued_organization_id" UUID,
  -- The last time the patient was shown the resets done to the account, so the next sign-in can report the new ones.
  ADD COLUMN "resets_seen_at" TIMESTAMP(3);
