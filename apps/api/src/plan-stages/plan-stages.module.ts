import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { PlanSettingsModule } from '../plan-settings/plan-settings.module';
import { GrowthModule } from '../growth/growth.module';
import {
  PlanStagesAdminController,
  PlanStagesMineController,
  PlanStagesPublicController,
} from './plan-stages.controller';
import { PlanStagesService } from './plan-stages.service';

/**
 * «المراحل والميزات»: the four packages, the one feature list, and the line a clinic reads on its own account. It reads
 * the trial length from the plans module and the switches from the growth module, so there is exactly one copy of each
 * of those facts in the platform.
 */
@Module({
  imports: [PlanSettingsModule, GrowthModule],
  controllers: [PlanStagesPublicController, PlanStagesMineController, PlanStagesAdminController],
  providers: [PlanStagesService, PlatformAdminGuard, SessionAuthGuard],
  exports: [PlanStagesService],
})
export class PlanStagesModule {}
