-- The directory line «دليل مطوبس الطبي», the fourth and smallest of the four lines above the search field. It moves into
-- the settings row so the owner edits it from «الرئيسية» like the other three instead of needing a deploy; a null reads
-- as the approved wording, so an older row and a fresh database render the same page.
ALTER TABLE "homepage_settings" ADD COLUMN "kicker_ar" VARCHAR(160);
