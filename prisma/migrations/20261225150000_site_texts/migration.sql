-- «النصوص»: one row per sentence the owner changed, keyed by the permanent key the code carries.
-- No seed: a key with no row reads the default that ships with the code, so a fresh database and the live site draw the
-- same page. A row whose text is cleared is deleted, which is what "back to the default" means.
CREATE TABLE "site_texts" (
    "key" VARCHAR(120) NOT NULL,
    "text_ar" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "site_texts_pkey" PRIMARY KEY ("key")
);
