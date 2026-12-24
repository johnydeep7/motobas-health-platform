-- «خطة العيادة»: what a clinic is on - listed only, its reports open, or what comes after it grows.
--
-- This is a commercial key, not a consent: it says what the clinic pays for, and it never stands in for the patient's
-- agreement to anything. Every existing clinic starts on FREE, which is exactly how the platform behaves today, so this
-- migration changes no behaviour on its own.
CREATE TYPE "ClinicPlan" AS ENUM ('FREE', 'TIER_1', 'TIER_2');

ALTER TABLE "organizations"
  ADD COLUMN "plan" "ClinicPlan" NOT NULL DEFAULT 'FREE';
