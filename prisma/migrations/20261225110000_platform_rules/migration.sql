-- «قواعد المنصة»: the numbers that used to be constants in the code, in one row the owner writes from the panel.
--
-- Nothing is seeded. A null column reads as the value the code shipped with, so this migration changes no behaviour on
-- the live site; the row only exists once he saves something.
CREATE TABLE "platform_rules" (
    "id" VARCHAR(20) NOT NULL DEFAULT 'rules',
    "max_active_bookings_per_phone" INTEGER,
    "max_bookings_per_phone_per_hour" INTEGER,
    "pending_request_ttl_hours" INTEGER,
    "waitlist_hold_minutes" INTEGER,
    "default_cancel_cutoff_hours" INTEGER,
    "reminder_from_minute" INTEGER,
    "reminder_to_minute" INTEGER,
    "evening_from_minute" INTEGER,
    "evening_to_minute" INTEGER,
    "reminder_min_lead_minutes" INTEGER,
    "max_live_announcements" INTEGER,
    "session_hours" INTEGER,
    "max_failed_logins" INTEGER,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by" UUID,

    CONSTRAINT "platform_rules_pkey" PRIMARY KEY ("id")
);
