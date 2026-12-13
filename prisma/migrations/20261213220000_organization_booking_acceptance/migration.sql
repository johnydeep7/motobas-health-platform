-- The owner's booking policy for a whole facility, as one switch instead of a per-service edit.
--
-- AUTO means a booking confirms instantly, CONFIRM means it is a request the clinic confirms. Null means nobody ever
-- stated a policy: the services themselves decide, which is what keeps every existing facility exactly as it is until
-- the switch is touched. The column is a default for new services and a record of the last choice; the panel always
-- reads the services, so the switch can never claim something the services do not do.
ALTER TABLE "organizations" ADD COLUMN "booking_acceptance" VARCHAR(10);
