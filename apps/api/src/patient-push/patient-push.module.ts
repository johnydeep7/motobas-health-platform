import { Module } from '@nestjs/common';
import { PatientPushController } from './patient-push.controller';
import { PatientReminderJobs } from './patient-reminder.jobs';
import { PatientPushService } from './patient-push.service';

/** Free patient reminders: one public controller, one service, one cadence job. Needs nothing but the global Prisma. */
@Module({
  controllers: [PatientPushController],
  providers: [PatientPushService, PatientReminderJobs],
  exports: [PatientPushService],
})
export class PatientPushModule {}
