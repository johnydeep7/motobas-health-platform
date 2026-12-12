-- Facility result cards, the ad spaces above the results and on the home page, and the switches that keep every one of
-- them off until the owner turns it on. Nothing here changes a row that already exists: the three ALTERs add columns
-- with a default, and the two tables are new.

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "is_featured" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "branch_photos" ADD COLUMN     "is_cover" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "thumb_byte_size" INTEGER,
ADD COLUMN     "thumb_data" BYTEA,
ADD COLUMN     "thumb_height" INTEGER,
ADD COLUMN     "thumb_mime_type" VARCHAR(40),
ADD COLUMN     "thumb_width" INTEGER;

-- AlterTable
ALTER TABLE "directory_listings" ADD COLUMN     "is_featured" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "feature_switches" (
    "key" VARCHAR(40) NOT NULL,
    "label_ar" VARCHAR(120) NOT NULL,
    "description_ar" VARCHAR(400) NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "feature_switches_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "ad_slots" (
    "id" UUID NOT NULL,
    "placement" VARCHAR(20) NOT NULL,
    "title_ar" VARCHAR(120) NOT NULL,
    "link_url" VARCHAR(600) NOT NULL,
    "image_mime_type" VARCHAR(40) NOT NULL,
    "image_byte_size" INTEGER NOT NULL,
    "image_width" INTEGER NOT NULL,
    "image_height" INTEGER NOT NULL,
    "image_data" BYTEA NOT NULL,
    "small_mime_type" VARCHAR(40),
    "small_byte_size" INTEGER,
    "small_width" INTEGER,
    "small_height" INTEGER,
    "small_data" BYTEA,
    "starts_on" DATE,
    "ends_on" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ad_slots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ad_slots_placement_is_active_idx" ON "ad_slots"("placement", "is_active");

-- The switches themselves, off. A missing row already reads as off, so this insert only gives the admin panel
-- something to list and label; re-running it is harmless.
INSERT INTO "feature_switches" ("key", "label_ar", "description_ar", "is_enabled", "updated_at") VALUES
  ('FACILITY_CARD', 'البطاقة الكبيرة للمنشأة', 'المنشأة تظهر في نتائج البحث والدليل ببطاقة كبيرة: صورة، والاسم والتخصص، والمنطقة، وحالة «مفتوح دلوقتي»، وأقرب ميعاد متاح، وزر «احجز». لو مقفول، النتائج تفضل زي ما هي دلوقتي بالظبط.', false, CURRENT_TIMESTAMP),
  ('FACILITY_CARD_PHOTO', 'صورة أو لوجو المنشأة على البطاقة', 'تظهر الصورة اللي المنشأة رفعتها من صفحتها على البطاقة. لو مقفول، البطاقة تظهر من غير صورة.', false, CURRENT_TIMESTAMP),
  ('ADS_SEARCH_TOP', 'مساحة إعلان فوق نتائج البحث', 'مساحة واحدة فوق النتائج. مش بتظهر غير لما يكون فيه إعلان شغال في تواريخه، وبيتكتب عليها «إعلان». مفيش بيع ولا فاتورة، المساحة بس.', false, CURRENT_TIMESTAMP),
  ('ADS_HOME_BANNER', 'بانر إعلان في الصفحة الرئيسية', 'بانر في الرئيسية تحت البحث. نفس الشرط: إعلان شغال في تواريخه، ومكتوب عليه «إعلان».', false, CURRENT_TIMESTAMP),
  ('FEATURED_PLACEMENT', 'تثبيت منشأة في أول النتائج', 'المنشأة اللي عليها علامة «مثبتة» تطلع في أول نتائج البحث والدليل، وبيظهر عليها «إعلان». التثبيت بيتعمل من تبويب المنشآت أو الدليل.', false, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO NOTHING;
