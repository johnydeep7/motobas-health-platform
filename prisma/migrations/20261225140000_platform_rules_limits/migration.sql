-- The password minimum and the six patient-entry rate limits join «قواعد المنصة».
-- Every column is nullable: a row that never saved one reads as the value the code ships with, so a fresh database, a
-- rollback and the live site keep behaving the same way.
ALTER TABLE "platform_rules" ADD COLUMN "password_min_length" INTEGER;
ALTER TABLE "platform_rules" ADD COLUMN "patient_entry_per_hour" INTEGER;
ALTER TABLE "platform_rules" ADD COLUMN "patient_google_per_hour" INTEGER;
ALTER TABLE "platform_rules" ADD COLUMN "patient_email_start_per_hour" INTEGER;
ALTER TABLE "platform_rules" ADD COLUMN "patient_email_start_per_phone_per_hour" INTEGER;
ALTER TABLE "platform_rules" ADD COLUMN "patient_email_confirm_per_hour" INTEGER;
ALTER TABLE "platform_rules" ADD COLUMN "patient_clinic_confirm_per_hour" INTEGER;
