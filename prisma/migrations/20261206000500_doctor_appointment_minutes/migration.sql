-- Per-doctor default appointment length. Additive and safe with the code that predates it.
ALTER TABLE "doctor_profiles" ADD COLUMN IF NOT EXISTS "default_appointment_minutes" INTEGER NOT NULL DEFAULT 20;
