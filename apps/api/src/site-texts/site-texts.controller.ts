import { Body, Controller, Get, Header, Patch, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { UpdateSiteTextsDto } from './site-texts.dto';
import { SiteTextsService } from './site-texts.service';

/**
 * The words the site says, for a visitor: every sentence with what the owner wrote winning over what the code ships.
 * Nothing here is personal — it is the same answer for everyone, which is why it can be cached like the other public
 * reads and why the page still draws its shipped sentences if this read fails.
 */
@Controller('public/texts')
export class SiteTextsPublicController {
  constructor(private readonly texts: SiteTextsService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=60')
  read() {
    return this.texts.readPublic();
  }
}

/** «النصوص»: every line the owner can change, grouped by the page it lives on. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/texts')
export class SiteTextsAdminController {
  constructor(private readonly texts: SiteTextsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read() {
    return this.texts.readForAdmin();
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Body() body: UpdateSiteTextsDto) {
    return this.texts.update(req.platformAdmin!.id, body);
  }
}
