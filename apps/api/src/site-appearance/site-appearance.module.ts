import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { SiteAppearanceAdminController, SiteAppearancePublicController } from './site-appearance.controller';
import { SiteAppearanceService } from './site-appearance.service';

/**
 * The site's colours and logo: one row he edits in «تحكم الموقع», read by every page. Like the announcements module it
 * provides the administrator guard itself, so it needs nothing but the global PrismaService.
 */
@Module({
  controllers: [SiteAppearancePublicController, SiteAppearanceAdminController],
  providers: [SiteAppearanceService, PlatformAdminGuard],
  exports: [SiteAppearanceService],
})
export class SiteAppearanceModule {}
