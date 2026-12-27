import { Module } from '@nestjs/common';
import { PatientPushModule } from '../patient-push/patient-push.module';
import { PlatformRulesModule } from '../platform-rules/platform-rules.module';
import { MessagingModule } from '../messaging/messaging.module';
import { WaitlistAdminController, WaitlistPublicController, WaitlistStaffController } from './waitlist.controller';
import { WaitlistJobs } from './waitlist.jobs';
import { WaitlistService } from './waitlist.service';

/**
 * «قايمة الانتظار»: the offer, the notification, the clinic's list and the owner's settings, in one module.
 *
 * It leans on two things that already exist and cost nothing: the free Web Push channel the patient reminders ride, and
 * «قواعد المنصة», which owns the number that decides how long a time is kept.
 */
@Module({
  imports: [PatientPushModule, PlatformRulesModule, MessagingModule],
  controllers: [WaitlistPublicController, WaitlistStaffController, WaitlistAdminController],
  providers: [WaitlistService, WaitlistJobs],
  exports: [WaitlistService],
})
export class WaitlistModule {}
