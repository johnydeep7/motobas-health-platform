-- The managed area above the categories: «الأفضل» entries the owner writes freely, and customers' own words beside them.
-- Both are his to add, edit, delete, reorder and switch off from the panel, and both reach the web home and the app from
-- the same rows.

CREATE TABLE "home_highlights" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "title_ar" VARCHAR(120) NOT NULL,
    "body_ar" VARCHAR(400),
    "image_url" VARCHAR(500),
    "link_url" VARCHAR(500),
    "paid_label_ar" VARCHAR(20),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "home_highlights_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "home_highlights_sort_order_is_active_idx" ON "home_highlights"("sort_order", "is_active");

CREATE TABLE "home_testimonials" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name_ar" VARCHAR(80) NOT NULL,
    "quote_ar" VARCHAR(600) NOT NULL,
    "source_ar" VARCHAR(120),
    "rating" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "home_testimonials_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "home_testimonials_sort_order_is_active_idx" ON "home_testimonials"("sort_order", "is_active");
