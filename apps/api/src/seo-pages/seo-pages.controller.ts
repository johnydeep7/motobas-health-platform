import { Body, Controller, Get, Header, Put, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { UpdateSeoPageDto } from './seo-pages.dto';
import { SEO_PAGES_CACHE_SECONDS, SeoPagesService } from './seo-pages.service';

/**
 * What the collection pages read: the words the owner wrote for a specialty page, or for a specialty inside one
 * village. Open to visitors, carries nothing about them, and caches for a minute so the free instance is not asked on
 * every page view.
 */
@Controller('public/seo-pages')
export class SeoPagesPublicController {
  constructor(private readonly pages: SeoPagesService) {}

  @Get()
  @Header('Cache-Control', `public, max-age=${SEO_PAGES_CACHE_SECONDS}`)
  read() {
    return this.pages.read();
  }
}

/** His side: read every page's words, and save one. Guarded and audited like every panel action. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/seo-pages')
export class SeoPagesAdminController {
  constructor(private readonly pages: SeoPagesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read() {
    return this.pages.readForAdmin();
  }

  /** The pages he can write words for, with the numbers each one's words are built from. */
  @Get('pages')
  @Header('Cache-Control', 'no-store')
  pagesIndex() {
    return this.pages.pagesIndex();
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Body() body: UpdateSeoPageDto) {
    return this.pages.update(req.platformAdmin!.id, body);
  }
}
