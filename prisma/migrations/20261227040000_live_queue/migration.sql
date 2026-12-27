-- «الطابور الحي»: the clinic's own switch for the desk board, the wall screen and the patient's turn.
-- Default false, so a clinic that never asked for it keeps the site exactly as it is: the queue reads answer
-- «مقفول» instead of a list of names.
ALTER TABLE "organizations" ADD COLUMN "queue_enabled" BOOLEAN NOT NULL DEFAULT false;
