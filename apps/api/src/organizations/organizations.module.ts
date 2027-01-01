import { DoctorMeController } from './doctor-me.controller';
import { ClinicSignupController } from './clinic-signup.controller';
import { Module } from '@nestjs/common';
import { ClinicLimitsModule } from '../common/clinic-limits.module';
import { OrganizationsController } from './organizations.controller';
import { OrganizationsService } from './organizations.service';
import { DoctorDashboardService } from './doctor-dashboard.service';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { FacilityModule } from '../facility/facility.module';
import { SubmissionsModule } from '../submissions/submissions.module';
import { GrowthModule } from '../growth/growth.module';
import { DoctorVideosModule } from '../doctor-profiles/doctor-videos.module';
import { SpecialtyFormsModule } from '../specialty-forms/specialty-forms.module';
import { PlatformRulesModule } from '../platform-rules/platform-rules.module';
import { MedicalRecordModule } from '../medical-record/medical-record.module';

@Module({
  imports: [
    ClinicLimitsModule,
    SchedulingModule,
    FacilityModule,
    SubmissionsModule,
    GrowthModule,
    DoctorVideosModule,
    SpecialtyFormsModule,
    PlatformRulesModule,
    MedicalRecordModule,
  ],
  controllers: [OrganizationsController, DoctorMeController, ClinicSignupController],
  providers: [OrganizationsService, DoctorDashboardService, SessionAuthGuard, OrganizationMembershipGuard],
})
export class OrganizationsModule {}
