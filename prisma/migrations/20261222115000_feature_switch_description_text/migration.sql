-- The panel's switch copy is an Arabic paragraph, and on a database that counts bytes one of them runs past the 400
-- that a VARCHAR(400) allows: 20261222120000_feature_switch_copy writes that copy into feature_switches.description_ar
-- and stopped a database built from nothing at "value too long for type character varying(400)". The live database
-- never met the limit because it counts characters, and it took the widening later, in
-- 20261225120000_feature_switch_description_text, which was written after that failure was seen on a fresh database.
--
-- This release is that same widening, placed where a database built from nothing needs it: before the copy release.
-- Nothing else changes, and the copy release keeps the exact bytes it was applied with, so its checksum still matches.
-- On a database that already ran 20261225120000 the column is TEXT, and this statement leaves it TEXT.
ALTER TABLE "feature_switches" ALTER COLUMN "description_ar" TYPE TEXT;
