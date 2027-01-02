import { Body, Controller, Get, Header, Param, Post, Req, UseGuards } from '@nestjs/common';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { MarkPaidDto, RecordSubscriptionDto } from './subscriptions.dto';
import { SubscriptionsService } from './subscriptions.service';

/** His side: the subscription record, the expiry reminders and the arrears report. Record only — no money moves. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/subscriptions')
export class SubscriptionsAdminController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async read() {
    const [list, reminders, arrears] = await Promise.all([
      this.subscriptions.list(),
      this.subscriptions.reminders(),
      this.subscriptions.arrears(),
    ]);
    return { list, reminders, arrears };
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  record(@Req() req: PlatformAdminRequest, @Body() body: RecordSubscriptionDto) {
    return this.subscriptions.record(req.platformAdmin!.id, body);
  }

  @Post(':id/paid')
  @Header('Cache-Control', 'no-store')
  paid(@Param('id') id: string, @Body() body: MarkPaidDto) {
    return this.subscriptions.markPaid(id, body.paidAt);
  }

  @Post(':id/end')
  @Header('Cache-Control', 'no-store')
  end(@Param('id') id: string) {
    return this.subscriptions.end(id);
  }
}
