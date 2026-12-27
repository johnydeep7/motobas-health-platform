import { Module } from '@nestjs/common';
import { GrowthModule } from '../growth/growth.module';
import { PatientPushModule } from '../patient-push/patient-push.module';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { AdminFollowUpsController, ClinicFollowUpsController, DoctorFollowUpsController } from './visit-follow-ups.controller';
import { VisitFollowUpJobs } from './visit-follow-up.jobs';
import { VisitFollowUpsService } from './visit-follow-ups.service';

/**
 * «تذكير المتابعة»: one service, one cadence job, and three doors — the doctor's, the clinic's and the owner's. The
 * reminder itself goes out on the patient push channel that already exists, so this adds no provider and no cost.
 */
@Module({
  imports: [GrowthModule, PatientPushModule],
  controllers: [DoctorFollowUpsController, ClinicFollowUpsController, AdminFollowUpsController],
  providers: [VisitFollowUpsService, VisitFollowUpJobs, OrganizationMembershipGuard, PlatformAdminGuard],
  exports: [VisitFollowUpsService],
})
export class VisitFollowUpsModule {}
