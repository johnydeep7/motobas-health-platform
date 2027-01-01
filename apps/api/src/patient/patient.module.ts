import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GrowthModule } from '../growth/growth.module';
import { PatientController } from './patient.controller';
import { PatientClinicController } from './patient-clinic.controller';
import { PatientService } from './patient.service';
import { PatientEntryController } from './patient-entry.controller';
import { PatientEntryService } from './patient-entry.service';
import { GoogleIdentityService } from './google-identity.service';
import { PatientMailerService } from '../messaging/patient-mailer.service';
import { PlatformRulesModule } from '../platform-rules/platform-rules.module';
import { MedicalRecordModule } from '../medical-record/medical-record.module';

/**
 * «حساب المريض»: the patient's own account and record, and the desk's confirmation of a number. It needs the platform
 * login (one session for everyone) and the switches (one key turns the whole feature off), and nothing else.
 */
@Module({
  imports: [AuthModule, GrowthModule, PlatformRulesModule, MedicalRecordModule],
  controllers: [PatientController, PatientClinicController, PatientEntryController],
  providers: [PatientService, PatientEntryService, GoogleIdentityService, PatientMailerService],
  exports: [PatientService, PatientEntryService],
})
export class PatientModule {}
