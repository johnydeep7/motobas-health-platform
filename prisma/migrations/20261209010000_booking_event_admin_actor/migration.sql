-- An administrator is not a staff user, so an admin action on a booking records the administrator itself.
ALTER TABLE "booking_events" ADD COLUMN "actor_platform_admin_id" UUID;
