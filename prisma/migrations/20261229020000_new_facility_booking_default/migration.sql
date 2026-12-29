-- «المنشأة الجديدة تبدأ إزاي»: where the panel keeps the booking policy a new facility opens with.
--
-- The column is nullable and starts empty on every existing row, and null reads as AUTO in the code: the same value
-- every new facility got before this column existed. Nothing here rewrites an organization. No facility's current
-- policy is read from this column, and no booking already made changes. It only adds a place to store the choice the
-- owner makes from «المنشآت والفروع».
ALTER TABLE "platform_rules" ADD COLUMN "new_facility_booking_acceptance" VARCHAR(10);
