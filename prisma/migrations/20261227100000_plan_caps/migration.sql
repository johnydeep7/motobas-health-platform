-- «حدود الباقة المجانية»: how many branches and how many team accounts a clinic on the free stage may have.
--
-- Both columns are nullable, and a null is the shipped default (1 branch, 3 memberships), never a number nobody agreed
-- to. Nothing here changes a clinic: the cap is read when a new branch or a new membership is created, and a clinic
-- already above the cap keeps everything it has - it simply cannot add past the line until it drops below it.
ALTER TABLE "plan_settings" ADD COLUMN "free_branch_cap" INTEGER;
ALTER TABLE "plan_settings" ADD COLUMN "free_staff_cap" INTEGER;
