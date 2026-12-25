import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { SiteTextsAdminController, SiteTextsPublicController } from './site-texts.controller';
import { SiteTextsService } from './site-texts.service';

/**
 * «النصوص»: one table of the sentences the owner changed, and the defaults that ship with the code. It provides the
 * administrator guard itself, like the other settings modules, so it needs only the global PrismaService.
 */
@Module({
  controllers: [SiteTextsAdminController, SiteTextsPublicController],
  providers: [SiteTextsService, PlatformAdminGuard],
  exports: [SiteTextsService],
})
export class SiteTextsModule {}
