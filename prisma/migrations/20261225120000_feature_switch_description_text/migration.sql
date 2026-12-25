-- The switch copy is an Arabic paragraph, and one of them already ran past 400 characters: the release that wrote the
-- panel's words back into the row failed on a fresh database for exactly that reason. TEXT carries whatever length the
-- panel writes, so this column stops being a limit on what the owner may be told about a switch.
--
-- Append-only: the release that seeded that copy is left exactly as it was, because it is applied on the live database
-- and editing an applied migration breaks its checksum and blocks every deploy after it. A brand-new database therefore
-- needs a baseline first - see docs/OPERATIONS.md, "A database from nothing".
ALTER TABLE "feature_switches" ALTER COLUMN "description_ar" TYPE TEXT;
