import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { PublicGrowthController } from './public-growth.controller';
import { AdminGrowthController } from './admin-growth.controller';
import { AdsService } from './ads.service';
import { FeaturesService } from './features.service';

/**
 * The switches the owner flips and the ad spaces they turn on. Both services are exported, because the directory and
 * the home page ask them what they may draw: the switches decide, not the pages.
 */
@Module({
  controllers: [PublicGrowthController, AdminGrowthController],
  providers: [FeaturesService, AdsService, PlatformAdminGuard],
  exports: [FeaturesService, AdsService],
})
export class GrowthModule {}
