import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { GrowthModule } from '../growth/growth.module';
import { PatientController } from './patient.controller';
import { PatientClinicController } from './patient-clinic.controller';
import { PatientService } from './patient.service';

/**
 * «حساب المريض»: the patient's own account and record, and the desk's confirmation of a number. It needs the platform
 * login (one session for everyone) and the switches (one key turns the whole feature off), and nothing else.
 */
@Module({
  imports: [AuthModule, GrowthModule],
  controllers: [PatientController, PatientClinicController],
  providers: [PatientService],
  exports: [PatientService],
})
export class PatientModule {}
