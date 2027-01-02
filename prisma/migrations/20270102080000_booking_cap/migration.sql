-- «سقف الحجوزات في الباقة المجانية»: three nullable columns on the platform's own settings row. Additive only; null
-- means the shipped default (300 bookings a month, 10% overage, stop at the cap).
ALTER TABLE "plan_settings"
ADD COLUMN "free_bookings_per_month" INTEGER,
ADD COLUMN "free_bookings_overage_percent" INTEGER,
ADD COLUMN "free_booking_cap_action" VARCHAR(10);
