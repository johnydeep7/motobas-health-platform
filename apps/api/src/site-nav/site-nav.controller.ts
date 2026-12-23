import { Body, Controller, Get, Header, Patch, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { UpdateSiteNavDto } from './site-nav.dto';
import { SITE_NAV_CACHE_SECONDS, SiteNavService } from './site-nav.service';

/**
 * What the header of every page draws: the links he keeps, in his order. Open to visitors, carries nothing about them,
 * and caches for a minute so the free instance is not asked on every page view.
 */
@Controller('public/site-nav')
export class SiteNavPublicController {
  constructor(private readonly nav: SiteNavService) {}

  @Get()
  @Header('Cache-Control', `public, max-age=${SITE_NAV_CACHE_SECONDS}`)
  async read() {
    return { items: await this.nav.read() };
  }
}

/** His side: read every item with the page it opens, and save the list. Guarded and audited like every panel action. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/site-nav')
export class SiteNavAdminController {
  constructor(private readonly nav: SiteNavService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read() {
    return this.nav.readForAdmin();
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Body() body: UpdateSiteNavDto) {
    return this.nav.update(req.platformAdmin!.id, body);
  }
}
