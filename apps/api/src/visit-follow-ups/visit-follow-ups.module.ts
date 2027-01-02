import { Module } from '@nestjs/common';
import { GrowthModule } from '../growth/growth.module';
import { PatientPushModule } from '../patient-push/patient-push.module';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { AdminFollowUpsController, ClinicFollowUpsController, PatientFollowUpsController } from './visit-follow-ups.controller';
import { VisitFollowUpJobs } from './visit-follow-up.jobs';
import { VisitFollowUpsService } from './visit-follow-ups.service';

/**
 * «تذكير المتابعة»: one service, one cadence job, and three doors — the clinic's, the owner's and the patient's. The
 * reminder goes out on the patient push channel that already exists, so this adds no provider and no cost.
 */
@Module({
  imports: [GrowthModule, PatientPushModule],
  controllers: [ClinicFollowUpsController, AdminFollowUpsController, PatientFollowUpsController],
  providers: [VisitFollowUpsService, VisitFollowUpJobs, OrganizationMembershipGuard, PlatformAdminGuard],
  exports: [VisitFollowUpsService],
})
export class VisitFollowUpsModule {}
