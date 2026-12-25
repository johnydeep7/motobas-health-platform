import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { PlanSettingsAdminController, PlanSettingsPublicController } from './plan-settings.controller';
import { PlanSettingsService } from './plan-settings.service';

/**
 * «خطط العيادة»: the trial length, the three levels and their prices, written in the panel and read by the clinic's
 * card, the site and the refusal a free clinic reads on its reports. It provides the administrator guard itself, like
 * the other settings modules, so it needs nothing but the global PrismaService.
 */
@Module({
  controllers: [PlanSettingsPublicController, PlanSettingsAdminController],
  providers: [PlanSettingsService, PlatformAdminGuard],
  exports: [PlanSettingsService],
})
export class PlanSettingsModule {}
