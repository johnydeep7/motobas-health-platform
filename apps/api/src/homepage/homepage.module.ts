import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { HomepageAdminController, HomepagePublicController } from './homepage.controller';
import { HomeBlocksAdminController, HomeBlocksPublicController, HomeBlocksService } from './home-blocks.controller';
import { HomepageService } from './homepage.service';
import { DirectoryModule } from '../directory/directory.module';

/**
 * The home page's own copy, layout and numbers: one settings row the owner edits in the panel, and one public answer
 * that composes it with the directory and the bookings. Like the site-contact module it provides the administrator
 * guard itself, so it needs nothing but the global PrismaService.
 */
@Module({
  imports: [DirectoryModule],
  controllers: [HomepagePublicController, HomepageAdminController, HomeBlocksPublicController, HomeBlocksAdminController],
  providers: [HomepageService, HomeBlocksService, PlatformAdminGuard],
  exports: [HomepageService],
})
export class HomepageModule {}
