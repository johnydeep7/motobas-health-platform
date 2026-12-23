import { Body, Controller, Get, Header, Patch, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { UpdateSiteAppearanceDto } from './site-appearance.dto';
import { SITE_APPEARANCE_CACHE_SECONDS, SiteAppearanceService } from './site-appearance.service';

/**
 * What every page draws with: his colours and his logo. Open to visitors, carries nothing about them, and caches for a
 * minute so the free instance is not asked on every page view.
 */
@Controller('public/site-appearance')
export class SiteAppearancePublicController {
  constructor(private readonly appearance: SiteAppearanceService) {}

  @Get()
  @Header('Cache-Control', `public, max-age=${SITE_APPEARANCE_CACHE_SECONDS}`)
  read() {
    return this.appearance.read();
  }
}

/** His side: read the colours with their measured ratios, and save a change. Guarded and audited like every panel. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/site-appearance')
export class SiteAppearanceAdminController {
  constructor(private readonly appearance: SiteAppearanceService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read() {
    return this.appearance.readForAdmin();
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Body() body: UpdateSiteAppearanceDto) {
    return this.appearance.update(req.platformAdmin!.id, body);
  }
}
