import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ANNOUNCEMENT_CACHE_SECONDS, AnnouncementsService } from './announcements.service';
import { AnnouncementActiveDto, AnnouncementCreateDto, AnnouncementDeleteDto, AnnouncementUpdateDto } from './announcements.dto';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { FeaturesService } from '../growth/features.service';

/**
 * The public read the site and the app make after the page has already painted.
 *
 * It never requires a session, never touches the visitor's identity and answers `[]` when nothing is live, so the
 * clients can call it on every page load without a cost beyond one indexed query.
 */
@Controller('announcements')
export class AnnouncementsController {
  constructor(
    private readonly announcements: AnnouncementsService,
    private readonly features: FeaturesService,
  ) {}

  @Get()
  @Header('Cache-Control', `public, max-age=${ANNOUNCEMENT_CACHE_SECONDS}`)
  async list(@Query('audience') audience?: string) {
    // مقفول = مفيش إعلان بيوصل للزوار. الإعلانات نفسها بتفضل محفوظة في اللوحة.
    if (!(await this.features.isOn('ANNOUNCEMENTS'))) return [];
    return this.announcements.listLive(audience?.toLowerCase() === 'app' ? 'APP' : 'WEB');
  }
}

/**
 * The owner's own side: write, edit, switch on and off, delete. Guarded by the same administrator session as every
 * other panel action, and every change is written to the audit log.
 */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/announcements')
export class AnnouncementsAdminController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Get() list() {
    return this.announcements.list();
  }

  @Post()
  create(@Req() req: PlatformAdminRequest, @Body() body: AnnouncementCreateDto) {
    return this.announcements.create(req.platformAdmin!.id, body);
  }

  @Patch(':id')
  update(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: AnnouncementUpdateDto) {
    return this.announcements.update(req.platformAdmin!.id, id, body);
  }

  @Post(':id/active')
  setActive(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: AnnouncementActiveDto) {
    return this.announcements.setActive(req.platformAdmin!.id, id, body);
  }

  @Delete(':id')
  remove(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: AnnouncementDeleteDto) {
    return this.announcements.remove(req.platformAdmin!.id, id, body);
  }
}
