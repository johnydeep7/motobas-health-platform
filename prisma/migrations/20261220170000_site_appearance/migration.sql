-- The site's own colours and logo, written by the owner in «تحكم الموقع» instead of in the code. One row. A null
-- column reads as the value the site ships with, so a fresh database and a rollback render the same site.
CREATE TABLE "site_appearance_settings" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'look',
    "brand_color" VARCHAR(7),
    "brand_dark_color" VARCHAR(7),
    "accent_color" VARCHAR(7),
    "page_color" VARCHAR(7),
    "band_color" VARCHAR(7),
    "gradient_start" VARCHAR(7),
    "gradient_end" VARCHAR(7),
    "logo_url" VARCHAR(500),
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "site_appearance_settings_pkey" PRIMARY KEY ("id")
);
