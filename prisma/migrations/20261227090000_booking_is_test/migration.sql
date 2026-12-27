-- «حجز تجريبي»: one flag that says a booking was made to test the system, not by a patient.
--
-- The public home page turns the month's confirmed bookings into a goal a visitor reads («وصلنا ١٥ من ١٠٠»), and a test
-- booking is not a booking: a figure built on review agents' clicks is a false number on a page that promises honesty.
-- The flag defaults to false, so every booking that already exists and every booking the site makes stays a real one
-- unless somebody marks it otherwise. Nothing is rewritten here: no existing row is touched, and the count that uses
-- this column also skips the names that were used for test data before the column existed.
ALTER TABLE "bookings" ADD COLUMN "is_test" BOOLEAN NOT NULL DEFAULT false;
