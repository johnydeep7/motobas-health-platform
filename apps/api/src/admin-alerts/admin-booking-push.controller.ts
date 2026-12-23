import { Body, Controller, Get, Header, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { AdminPushSubscribeDto, AdminPushUnsubscribeDto } from './admin-booking-push.dto';
import { AdminBookingPushService } from './admin-booking-push.service';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';

/**
 * The owner's booking alerts on his own browser. Everything here is behind the administrator session, so a device is
 * only ever registered by the person whose account it is, and the config route carries nothing but the public key the
 * browser needs to subscribe.
 */
@Controller('platform-admin/push')
@UseGuards(PlatformAdminGuard)
export class AdminBookingPushController {
  constructor(private readonly push: AdminBookingPushService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  status(@Req() req: PlatformAdminRequest) {
    return this.push.status(req.platformAdmin!.id);
  }

  @Post('subscribe')
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  subscribe(@Req() req: PlatformAdminRequest, @Body() body: AdminPushSubscribeDto) {
    return this.push.subscribe(req.platformAdmin!.id, body.subscription);
  }

  @Post('unsubscribe')
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  unsubscribe(@Req() req: PlatformAdminRequest, @Body() body: AdminPushUnsubscribeDto) {
    return this.push.unsubscribe(req.platformAdmin!.id, body.endpoint);
  }

  /** A sample alert to this account's own devices: proof the phone is listening, before a real booking depends on it. */
  @Post('test')
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  test(@Req() req: PlatformAdminRequest) {
    return this.push.sendTest(req.platformAdmin!.id);
  }
}
