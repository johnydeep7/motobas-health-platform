-- Indexes for the two public filters that had none, and a trigram index for the folded search.
--
-- The directory filters by village and by the kind of place on every page view. The speciality filter has had an index
-- since the beginning; these two did not, so the database read the whole table for them. Both are shaped like the
-- speciality one: the two columns every public read already filters on first, then the column being filtered.
CREATE INDEX "directory_listings_is_published_verification_status_village_idx"
  ON "directory_listings"("is_published", "verification_status", "village_name_ar");
CREATE INDEX "directory_listings_is_published_verification_status_kind_idx"
  ON "directory_listings"("is_published", "verification_status", "kind");

-- The service search compares folded text («اسنان» has to reach «أسنان»), which is a `LIKE '%word%'` and can only use
-- an index with pg_trgm. The folding expression is the one in `directory-services.service.ts`, character for character:
-- if one changes, both must, or the index is silently never used.
--
-- Prisma's schema language cannot describe a GIN trigram index, so these six live only here. A future
-- `prisma migrate dev` will therefore offer to drop them as "extra" indexes: delete those lines from the generated
-- migration, they are not drift to clean up.
--
-- Nothing here may stop a deploy. The extension is created only if the server offers it, and if it cannot be created
-- the notice says so and the search stays a sequential scan, which is what it is today.
DO $$
DECLARE
  folded CONSTANT text := $expr$translate(lower(regexp_replace(coalesce(%s, ''), '[ً-ٰ]', '', 'g')), 'أإآٱىة', 'اااايه')$expr$;
  target record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
    BEGIN
      CREATE EXTENSION pg_trgm;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_trgm is not available here (%); the folded search keeps using a sequential scan', SQLERRM;
      RETURN;
    END;
  END IF;
  FOR target IN
    SELECT * FROM (VALUES
      ('medical_services', 'name_ar'),
      ('branches', 'name'),
      ('villages', 'name_ar'),
      ('districts', 'name_ar'),
      ('organizations', 'name'),
      ('doctor_profiles', 'full_name')
    ) AS t(tbl, col)
  LOOP
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I USING gin ((%s) gin_trgm_ops)',
      target.tbl || '_' || target.col || '_folded_trgm', target.tbl, format(folded, target.col));
  END LOOP;
END $$;
