import { Body, Controller, Get, Header, Patch, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { UpdateHomepageDto } from './homepage.dto';
import { HOMEPAGE_CACHE_SECONDS, HomepageService } from './homepage.service';

/**
 * What the home page is built from: the copy and the section order the owner saved, the numbers counted from the
 * directory and the bookings right now, the places open at this minute, and the offers running today. Open to
 * visitors, carries nothing about them, and caches for a minute so the free instance is not asked on every visit.
 */
@Controller('public/homepage')
export class HomepagePublicController {
  constructor(private readonly homepage: HomepageService) {}

  @Get()
  @Header('Cache-Control', `public, max-age=${HOMEPAGE_CACHE_SECONDS}`)
  read() {
    return this.homepage.page();
  }
}

/** His side: read the settings the page is built from, and save a change. Guarded and audited like every panel action. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/homepage')
export class HomepageAdminController {
  constructor(private readonly homepage: HomepageService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read() {
    return this.homepage.readForAdmin();
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Body() body: UpdateHomepageDto) {
    return this.homepage.update(req.platformAdmin!.id, body);
  }
}
