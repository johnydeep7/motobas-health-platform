import { Module } from '@nestjs/common';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { LabAdminController, LabClinicController, LabPublicController } from './labs.controller';
import { LabsService } from './labs.service';
import { GrowthModule } from '../growth/growth.module';

/**
 * «المعمل»: the patient's request, the lab's three queues, and the owner's read.
 *
 * No new provider, no new job, no new storage: a request is rows in the database the platform already runs, and the lab
 * is told about it by the queue on its own screen. A message channel to the patient would cost money and none exists
 * yet, so the screen says the lab calls instead of promising a message it cannot send.
 */
@Module({
  imports: [GrowthModule],
  controllers: [LabPublicController, LabClinicController, LabAdminController],
  providers: [LabsService, OrganizationMembershipGuard, PlatformAdminGuard],
  exports: [LabsService],
})
export class LabsModule {}
