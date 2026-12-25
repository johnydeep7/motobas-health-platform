import { Body, Controller, Get, Header, Patch, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { UpdatePlanStagesDto } from './plan-stages.dto';
import { PLAN_STAGES_CACHE_SECONDS } from './plan-stages.defaults';
import { PlanStagesService } from './plan-stages.service';

/**
 * What the signup page and any other public card may draw: the stages he left visible, in his order, each with its own
 * name, its price and the features that are really in it. Open to visitors — it carries nothing about any clinic — and
 * caches for a minute.
 */
@Controller('public/plan-stages')
export class PlanStagesPublicController {
  constructor(private readonly stages: PlanStagesService) {}

  @Get()
  @Header('Cache-Control', `public, max-age=${PLAN_STAGES_CACHE_SECONDS}`)
  read() {
    return this.stages.readPublic();
  }
}

/**
 * The one line a signed-in clinic or doctor reads on their own account: «أنت على باقة …». It answers with the places
 * this person belongs to and nothing else, so a member never reads another clinic's package.
 */
@UseGuards(SessionAuthGuard)
@Controller('plan-stages')
export class PlanStagesMineController {
  constructor(private readonly stages: PlanStagesService) {}

  @Get('mine')
  @Header('Cache-Control', 'no-store')
  mine(@Req() req: AuthenticatedRequest) {
    return this.stages.forUser(req.authUser!.id);
  }
}

/** His side: the four stages, the feature list, the switches and the trial length, and one audited save. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/plan-stages')
export class PlanStagesAdminController {
  constructor(private readonly stages: PlanStagesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read() {
    return this.stages.readForAdmin();
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Body() body: UpdatePlanStagesDto) {
    return this.stages.update(req.platformAdmin!.id, body);
  }
}
