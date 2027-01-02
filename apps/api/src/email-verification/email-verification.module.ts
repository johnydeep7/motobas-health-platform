import { Module } from '@nestjs/common';
import { PatientMailerService } from '../messaging/patient-mailer.service';
import { EmailVerificationController } from './email-verification.controller';
import { EmailVerificationService } from './email-verification.service';

/** «تأكيد البريد»: a six-digit code by email and the date it was confirmed. */
@Module({
  controllers: [EmailVerificationController],
  providers: [EmailVerificationService, PatientMailerService],
})
export class EmailVerificationModule {}
