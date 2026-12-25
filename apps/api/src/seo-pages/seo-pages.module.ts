import { Module } from '@nestjs/common';
import { DirectoryModule } from '../directory/directory.module';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { SeoPagesAdminController, SeoPagesPublicController } from './seo-pages.controller';
import { SeoPagesService } from './seo-pages.service';

/**
 * The words the collection pages carry, written by the owner in the panel: one row, read by every specialty page and
 * every specialty-inside-a-village page. Like the site-contact module it provides the administrator guard itself, so it
 * needs nothing but the global PrismaService.
 */
@Module({
  imports: [DirectoryModule],
  controllers: [SeoPagesPublicController, SeoPagesAdminController],
  providers: [SeoPagesService, PlatformAdminGuard],
  exports: [SeoPagesService],
})
export class SeoPagesModule {}
