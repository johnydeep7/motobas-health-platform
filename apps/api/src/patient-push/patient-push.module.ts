import { Module } from '@nestjs/common';
import { PatientPushController } from './patient-push.controller';
import { PatientReminderJobs } from './patient-reminder.jobs';
import { PatientPushService } from './patient-push.service';
import { PlatformRulesModule } from '../platform-rules/platform-rules.module';

/** Free patient reminders: one public controller, one service, one cadence job. Needs nothing but the global Prisma. */
@Module({
  imports: [PlatformRulesModule],
  controllers: [PatientPushController],
  providers: [PatientPushService, PatientReminderJobs],
  exports: [PatientPushService],
})
export class PatientPushModule {}
