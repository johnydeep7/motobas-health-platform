-- «فاضل ٣ على دورك»: the third reminder, once per visit per device.
ALTER TABLE "patient_push_subscriptions" ADD COLUMN "queue_reminded_for" TIMESTAMPTZ(3);
