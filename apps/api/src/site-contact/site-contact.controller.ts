import { Body, Controller, Get, Header, Patch, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { UpdateSiteContactDto } from './site-contact.dto';
import { SITE_CONTACT_CACHE_SECONDS, SiteContactService } from './site-contact.service';

/**
 * What /contact and the footer read: the owner's own details, stored rather than written into the code, so a phone or
 * a WhatsApp number he adds later appears without a deploy. Open to visitors, carries nothing about them, and caches
 * for a minute so the free instance is not asked on every page view.
 */
@Controller('public/site-contact')
export class SiteContactPublicController {
  constructor(private readonly settings: SiteContactService) {}

  @Get()
  @Header('Cache-Control', `public, max-age=${SITE_CONTACT_CACHE_SECONDS}`)
  read() {
    return this.settings.read();
  }
}

/** His side: read the details with the phone count, and save a change. Guarded and audited like every panel action. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/site-contact')
export class SiteContactAdminController {
  constructor(private readonly settings: SiteContactService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read() {
    return this.settings.readForAdmin();
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Body() body: UpdateSiteContactDto) {
    return this.settings.update(req.platformAdmin!.id, body);
  }
}
