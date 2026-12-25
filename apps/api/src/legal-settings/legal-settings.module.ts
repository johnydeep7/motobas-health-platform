import { Module } from '@nestjs/common';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { LegalSettingsAdminController, LegalSettingsPublicController } from './legal-settings.controller';
import { LegalSettingsService } from './legal-settings.service';

/**
 * «صفحات القانون»: the three switches that decide whether the site shows privacy, terms and account deletion. The words
 * themselves are in the texts table, so this module owns only publication. It provides the administrator guard itself,
 * like the other settings modules, and needs nothing but the global PrismaService.
 */
@Module({
  controllers: [LegalSettingsPublicController, LegalSettingsAdminController],
  providers: [LegalSettingsService, PlatformAdminGuard],
  exports: [LegalSettingsService],
})
export class LegalSettingsModule {}
