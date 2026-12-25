-- «ظهور على جوجل»: the words each collection page carries, written by the owner in the panel.
--
-- Nothing is seeded. A missing row, a missing key and an empty column all read as the words the code builds from the
-- directory's own data, so this migration changes no page on the live site on the day it ships.
CREATE TABLE "seo_page_settings" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'seo',
    "pages" JSONB,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "seo_page_settings_pkey" PRIMARY KEY ("id")
);
