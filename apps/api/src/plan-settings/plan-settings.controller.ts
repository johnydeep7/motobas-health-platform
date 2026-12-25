import { Body, Controller, Get, Header, Patch, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { UpdatePlanSettingsDto } from './plan-settings.dto';
import { PLAN_SETTINGS_CACHE_SECONDS } from './plan-settings.defaults';
import { PlanSettingsService } from './plan-settings.service';

/**
 * What the site may say about the plans: the three levels with their Arabic words, and the monthly prices only while he
 * allows them on the site. Open to visitors — it carries nothing about any clinic — and caches for a minute.
 */
@Controller('public/plan-settings')
export class PlanSettingsPublicController {
  constructor(private readonly plans: PlanSettingsService) {}

  @Get()
  @Header('Cache-Control', `public, max-age=${PLAN_SETTINGS_CACHE_SECONDS}`)
  read() {
    return this.plans.readPublic();
  }
}

/** His side: the values, the shipped defaults and the limits, and one save that is audited field by field. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/plan-settings')
export class PlanSettingsAdminController {
  constructor(private readonly plans: PlanSettingsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read() {
    return this.plans.readForAdmin();
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Body() body: UpdatePlanSettingsDto) {
    return this.plans.update(req.platformAdmin!.id, body);
  }
}
