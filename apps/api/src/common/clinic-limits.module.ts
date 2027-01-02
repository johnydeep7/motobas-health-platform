import { Module } from '@nestjs/common';
import { PlanSettingsModule } from '../plan-settings/plan-settings.module';
import { ClinicLimitsService } from './clinic-limits.service';

/**
 * «حدود الباقة»: one provider, imported by every module whose code can create a branch or a membership, so the rule is
 * read the same way from the panel, the signup form and the clinic's own screen.
 */
@Module({
  imports: [PlanSettingsModule],
  providers: [ClinicLimitsService],
  exports: [ClinicLimitsService],
})
export class ClinicLimitsModule {}
