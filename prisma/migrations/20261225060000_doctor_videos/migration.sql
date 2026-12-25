-- «فيديوهات الأطباء»: a short video on a doctor's public page.
--
-- The link only: the platform runs on free hosting with no file storage and a small database, so the bytes stay on
-- YouTube and nothing is downloaded from there until a patient presses play. The row holds the id the link was read
-- into, so the page builds its player from the id and never from whatever was pasted.
--
-- Nothing reads this table until the owner opens the switch DOCTOR_VIDEOS, which ships off, so this migration changes
-- no behaviour on its own.
CREATE TABLE "doctor_videos" (
    "id" UUID NOT NULL,
    "doctor_id" UUID NOT NULL,
    "provider" VARCHAR(20) NOT NULL DEFAULT 'YOUTUBE',
    "video_id" VARCHAR(20) NOT NULL,
    "title_ar" VARCHAR(120),
    "position" INTEGER NOT NULL DEFAULT 0,
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "doctor_videos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "doctor_videos_doctor_id_video_id_key" ON "doctor_videos"("doctor_id", "video_id");
CREATE INDEX "doctor_videos_doctor_id_position_idx" ON "doctor_videos"("doctor_id", "position");

ALTER TABLE "doctor_videos" ADD CONSTRAINT "doctor_videos_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "doctor_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
