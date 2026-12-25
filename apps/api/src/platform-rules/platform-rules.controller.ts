import { Body, Controller, Get, Header, Patch, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { UpdatePlatformRulesDto } from './platform-rules.dto';
import { PlatformRulesService } from './platform-rules.service';

/**
 * «قواعد المنصة»: the numbers that shape what a patient meets, in one screen he edits himself.
 *
 * Guarded like every other panel: the values decide limits and windows for the whole platform, so reading them is an
 * administrator's business and every save is in the change log.
 */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/rules')
export class PlatformRulesAdminController {
  constructor(private readonly rules: PlatformRulesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read() {
    return this.rules.readForAdmin();
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Body() body: UpdatePlatformRulesDto) {
    return this.rules.update(req.platformAdmin!.id, body);
  }
}
