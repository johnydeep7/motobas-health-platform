import { Body, Controller, Get, Header, Post } from '@nestjs/common';
import { SubscribePatientPushDto, UnsubscribePatientPushDto } from './patient-push.dto';
import { PatientPushService } from './patient-push.service';

/**
 * What the booking page and the manage page call. Public, because a booking needs no account: the booking's own
 * management token is the proof, and the config route carries nothing but the server's public key.
 */
@Controller('public/patient-reminders')
export class PatientPushController {
  constructor(private readonly push: PatientPushService) {}

  @Get('config')
  @Header('Cache-Control', 'no-store')
  config() {
    return this.push.config();
  }

  @Post('subscribe')
  @Header('Cache-Control', 'no-store')
  subscribe(@Body() body: SubscribePatientPushDto) {
    return this.push.subscribe(body.publicReference, body.manageToken, body.subscription);
  }

  @Post('unsubscribe')
  @Header('Cache-Control', 'no-store')
  unsubscribe(@Body() body: UnsubscribePatientPushDto) {
    return this.push.unsubscribe(body.publicReference, body.manageToken, body.endpoint);
  }
}
