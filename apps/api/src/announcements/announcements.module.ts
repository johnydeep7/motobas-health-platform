import { Module } from '@nestjs/common';
import { AnnouncementsAdminController, AnnouncementsController } from './announcements.controller';
import { AnnouncementsService } from './announcements.service';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';

/**
 * Announcements: the public read the site and the app call after paint, and the owner's admin side.
 * The administrator guard is provided here rather than imported from PlatformAdminModule so this feature stays a
 * self-contained module; it only needs the global PrismaService.
 */
@Module({
  controllers: [AnnouncementsController, AnnouncementsAdminController],
  providers: [AnnouncementsService, PlatformAdminGuard],
  exports: [AnnouncementsService],
})
export class AnnouncementsModule {}
