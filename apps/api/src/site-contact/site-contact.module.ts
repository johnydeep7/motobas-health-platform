import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { SiteContactAdminController, SiteContactPublicController } from './site-contact.controller';
import { SiteContactService } from './site-contact.service';

/**
 * The site's own contact details: one row the owner edits in the panel, read by /contact and by the footer. Like the
 * announcements module it provides the administrator guard itself, so it needs nothing but the global PrismaService.
 */
@Module({
  controllers: [SiteContactPublicController, SiteContactAdminController],
  providers: [SiteContactService, PlatformAdminGuard],
  exports: [SiteContactService],
})
export class SiteContactModule {}
