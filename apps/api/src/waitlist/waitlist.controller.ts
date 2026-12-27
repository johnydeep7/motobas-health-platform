import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { SessionAuthGuard, type AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { OrganizationRoles } from '../auth/guards/organization-roles.decorator';
import { PlatformAdminGuard, type PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import {
  UpdateWaitlistSettingsDto,
  WaitlistJoinDto,
  WaitlistLinkDto,
  WaitlistOfferActionDto,
  WaitlistPushSubscribeDto,
  WaitlistPushUnsubscribeDto,
} from './waitlist.dto';
import { WaitlistService } from './waitlist.service';

/**
 * The patient's side: joining, their own page, answering an offer, and the browser notification that tells them one
 * opened. Public, because a waiting list needs no account — the entry's own secret is the proof, the same way a
 * booking's management token is.
 */
@Controller()
export class WaitlistPublicController {
  constructor(private readonly waitlist: WaitlistService) {}

  /** «عايز أقرب ميعاد» from the booking page of a day that is full. */
  @Post('bookings/waitlist')
  @Header('Cache-Control', 'no-store')
  join(@Body() body: WaitlistJoinDto) {
    return this.waitlist.join(body);
  }

  /** Where they stand, and the time on offer right now if there is one. */
  @Post('bookings/waitlist/status')
  @Header('Cache-Control', 'no-store')
  status(@Body() body: WaitlistLinkDto) {
    return this.waitlist.status(body.entryId, body.token);
  }

  /** «شيل نفسي»: the patient takes their own name off the list, with the link they kept. */
  @Delete('bookings/waitlist/leave')
  @Header('Cache-Control', 'no-store')
  leave(@Body() body: WaitlistLinkDto) {
    return this.waitlist.leave(body.entryId, body.token);
  }

  /** One offer, as the page that opens from the notification shows it. */
  @Get('public/waitlist/offers/:offerId')
  @Header('Cache-Control', 'no-store')
  offer(@Param('offerId', new ParseUUIDPipe()) offerId: string, @Query('t') token?: string) {
    return this.waitlist.offerFor(offerId, token ?? '');
  }

  @Post('public/waitlist/offers/:offerId/accept')
  @Header('Cache-Control', 'no-store')
  accept(@Param('offerId', new ParseUUIDPipe()) offerId: string, @Body() body: WaitlistOfferActionDto) {
    return this.waitlist.acceptOffer(offerId, body.token);
  }

  @Post('public/waitlist/offers/:offerId/decline')
  @Header('Cache-Control', 'no-store')
  decline(@Param('offerId', new ParseUUIDPipe()) offerId: string, @Body() body: WaitlistOfferActionDto) {
    return this.waitlist.declineOffer(offerId, body.token);
  }

  @Post('public/waitlist/reminders/subscribe')
  @Header('Cache-Control', 'no-store')
  subscribe(@Body() body: WaitlistPushSubscribeDto) {
    return this.waitlist.subscribePush(body.entryId, body.token, body.subscription);
  }

  @Post('public/waitlist/reminders/unsubscribe')
  @Header('Cache-Control', 'no-store')
  unsubscribe(@Body() body: WaitlistPushUnsubscribeDto) {
    return this.waitlist.unsubscribePush(body.entryId, body.token, body.endpoint);
  }
}

/** The clinic's own list, and taking a time for a patient who answered on the phone instead of the browser. */
@UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
@Controller('bookings/organizations/:organizationId/branches/:branchId/waitlist')
export class WaitlistStaffController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Get()
  @OrganizationRoles('OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION')
  @Header('Cache-Control', 'no-store')
  list(
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Query('date') date?: string,
    @Query('all') all?: string,
  ) {
    return this.waitlist.listForBranch(organizationId, branchId, { date, includeClosed: all === '1' });
  }

  @Post(':offerId/claim')
  @OrganizationRoles('OWNER', 'MANAGER', 'RECEPTION')
  @Header('Cache-Control', 'no-store')
  claim(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('offerId', new ParseUUIDPipe()) offerId: string,
  ) {
    return this.waitlist.claimForPatient(organizationId, branchId, offerId, req.authUser!.id);
  }
}

/** The owner's side: the switch, the numbers, the words, and every list on the platform. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage/waitlist')
export class WaitlistAdminController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query('clinic') clinic?: string, @Query('status') status?: string, @Query('date') date?: string) {
    return this.waitlist.listForAdmin({ clinic, status, date });
  }

  @Get('settings')
  @Header('Cache-Control', 'no-store')
  settings() {
    return this.waitlist.readForAdmin();
  }

  @Patch('settings')
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Body() body: UpdateWaitlistSettingsDto) {
    return this.waitlist.updateSettings(req.platformAdmin!.id, body);
  }
}
