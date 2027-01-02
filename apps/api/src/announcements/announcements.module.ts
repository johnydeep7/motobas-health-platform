import { Module } from '@nestjs/common';
import { AnnouncementsAdminController, AnnouncementsController } from './announcements.controller';
import { AnnouncementsService } from './announcements.service';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { PlatformRulesModule } from '../platform-rules/platform-rules.module';
import { GrowthModule } from '../growth/growth.module';

/**
 * Announcements: the public read the site and the app call after paint, and the owner's admin side.
 * The administrator guard is provided here rather than imported from PlatformAdminModule so this feature stays a
 * self-contained module; it only needs the global PrismaService and the owner's rules (how many may be live at once).
 */
@Module({
  imports: [PlatformRulesModule, GrowthModule],
  controllers: [AnnouncementsController, AnnouncementsAdminController],
  providers: [AnnouncementsService, PlatformAdminGuard],
  exports: [AnnouncementsService],
})
export class AnnouncementsModule {}
