import { Body, Controller, Get, Header, Patch, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { UpdateReportSwitchesDto } from './report-settings.dto';
import { REPORT_SWITCHES_CACHE_SECONDS, ReportSettingsService } from './report-settings.service';

/**
 * What a clinic's own screen reads before it draws its reports: the blocks the owner switched off. Open to visitors —
 * it carries no patient data and nothing about any clinic — and caches for a minute.
 */
@Controller('public/report-switches')
export class ReportSwitchesPublicController {
  constructor(private readonly settings: ReportSettingsService) {}

  @Get()
  @Header('Cache-Control', `public, max-age=${REPORT_SWITCHES_CACHE_SECONDS}`)
  read() { return this.settings.read(); }
}

/** His side: read the list with the words the panel uses, and save a change. Guarded and audited. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/report-switches')
export class ReportSwitchesAdminController {
  constructor(private readonly settings: ReportSettingsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read() { return this.settings.readForAdmin(); }

  @Patch()
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Body() body: UpdateReportSwitchesDto) {
    return this.settings.update(req.platformAdmin!.id, body);
  }
}
