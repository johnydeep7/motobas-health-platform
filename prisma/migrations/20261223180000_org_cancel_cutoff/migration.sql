-- «الإلغاء قبل الميعاد»: how late a patient can still cancel their own booking, per facility.
--
-- The rule the owner set: a patient cannot cancel online inside the last hours before the appointment, the window is
-- two hours unless the clinic says otherwise, the clinic can always cancel, and the server refuses a late cancel
-- instead of only hiding the button. The window is therefore a column on the organisation, not an environment
-- variable, so the owner changes it from the admin panel without a deploy.
--
-- Null is the platform default (two hours) and is how every existing facility starts, so this migration changes no
-- behaviour on its own.
ALTER TABLE "organizations"
  ADD COLUMN "cancel_cutoff_hours" INTEGER;
