-- The greeting line above the headline, the same one the app opens with. Nullable like every other column here, so a
-- database that never saved one reads the approved default in the code.
ALTER TABLE "homepage_settings" ADD COLUMN "greeting_ar" VARCHAR(160);
