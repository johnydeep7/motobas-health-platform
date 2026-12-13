-- A message he is done with but does not want to delete: archived, out of the way, still readable.
--
-- Deliberately not a retention rule and not a scheduled job: the privacy policy says a message stays until the person
-- asks for it to be deleted, and deleting one is a deliberate act in the panel, not something that happens on a clock.
ALTER TYPE "InboundMessageStatus" ADD VALUE IF NOT EXISTS 'ARCHIVED';
