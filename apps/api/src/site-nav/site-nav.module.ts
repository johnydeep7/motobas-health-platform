import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { SiteNavAdminController, SiteNavPublicController } from './site-nav.controller';
import { SiteNavService } from './site-nav.service';

/**
 * The header's links: one row he edits in the panel, read by every page. Like the announcements module it provides the
 * administrator guard itself, so it needs nothing but the global PrismaService.
 */
@Module({
  controllers: [SiteNavPublicController, SiteNavAdminController],
  providers: [SiteNavService, PlatformAdminGuard],
  exports: [SiteNavService],
})
export class SiteNavModule {}
