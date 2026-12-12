import { Module } from '@nestjs/common';
import { GrowthModule } from '../growth/growth.module';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { SubmissionsController } from './submissions.controller';
import { AdminSubmissionsController } from './admin-submissions.controller';
import { SubmissionsService } from './submissions.service';

/**
 * Facility edits and the owner's approval of them. The service is exported because the staff profile screen asks it
 * whether edits are under review right now, and refuses a live save when they are.
 */
@Module({
  imports: [GrowthModule],
  controllers: [SubmissionsController, AdminSubmissionsController],
  providers: [SubmissionsService, PlatformAdminGuard],
  exports: [SubmissionsService],
})
export class SubmissionsModule {}
