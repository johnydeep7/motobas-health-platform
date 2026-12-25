import { Body, Controller, Get, Header, Patch, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { LEGAL_SETTINGS_CACHE_SECONDS } from './legal-settings.defaults';
import { UpdateLegalSettingsDto } from './legal-settings.dto';
import { LegalSettingsService } from './legal-settings.service';

/** Which legal pages are published. Open to visitors — it carries nothing about anyone — and caches for a minute. */
@Controller('public/legal-settings')
export class LegalSettingsPublicController {
  constructor(private readonly legal: LegalSettingsService) {}

  @Get()
  @Header('Cache-Control', `public, max-age=${LEGAL_SETTINGS_CACHE_SECONDS}`)
  read() {
    return this.legal.read();
  }
}

/** His side: the three switches, the shipped default, and one save audited page by page. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/legal-settings')
export class LegalSettingsAdminController {
  constructor(private readonly legal: LegalSettingsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read() {
    return this.legal.readForAdmin();
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Body() body: UpdateLegalSettingsDto) {
    return this.legal.update(req.platformAdmin!.id, body);
  }
}
