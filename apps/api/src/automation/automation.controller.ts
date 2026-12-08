import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { AutomationService } from './automation.service';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';

/**
 * What the platform's own automations are doing: delivery channels, the notification queue, the background jobs
 * and the saved daily digests. Platform owner only.
 */
@Controller('platform-admin/automation')
@UseGuards(PlatformAdminGuard)
export class AutomationController {
  constructor(private readonly automation: AutomationService) {}

  @Get('status')
  @Header('Cache-Control', 'no-store')
  status() {
    return this.automation.status();
  }

  /** A single Cairo day. Without ?date= it answers with yesterday, the day the digest is about. */
  @Get('digest')
  digest(@Query('date') date?: string) {
    return this.automation.digest(date || undefined);
  }

  @Get('digests')
  digests(@Query('limit') limit?: string) {
    return this.automation.storedDigests(limit ? Number(limit) : 7);
  }
}
