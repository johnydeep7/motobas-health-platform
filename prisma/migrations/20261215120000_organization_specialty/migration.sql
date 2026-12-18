-- The specialty a facility chose when it registered, kept until an admin approves it and the directory listing is
-- written with it. Nullable: every organisation that existed before this question has no answer, and the admin sets
-- the section in the panel as before.
ALTER TABLE "organizations" ADD COLUMN "specialty_ar" VARCHAR(120);
