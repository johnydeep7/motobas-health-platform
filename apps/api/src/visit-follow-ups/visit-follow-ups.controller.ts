import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Put, Query, Req, UseGuards } from '@nestjs/common';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { OrganizationRoles } from '../auth/guards/organization-roles.decorator';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { VisitFollowUpsService } from './visit-follow-ups.service';
import { AdminFollowUpUpdateDto, FollowUpQueryDto, FollowUpSettingsDto, SetFollowUpDto } from './visit-follow-ups.dto';

/** Who may set a follow-up on a visit: the doctor who saw the patient, and the desk that closes the visit. */
const FOLLOW_UP_ROLES = ['OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION'];

/** The doctor's own screen: his visits, his reminders. */
@Controller('me/doctor')
@UseGuards(SessionAuthGuard)
export class DoctorFollowUpsController {
  constructor(private readonly followUps: VisitFollowUpsService) {}

  @Get('follow-ups')
  @Header('Cache-Control', 'no-store')
  mine(@Req() req: AuthenticatedRequest) {
    return this.followUps.listForDoctor(req.authUser!.id);
  }

  @Put('bookings/:bookingId/follow-up')
  @Header('Cache-Control', 'no-store')
  set(@Req() req: AuthenticatedRequest, @Param('bookingId', new ParseUUIDPipe()) bookingId: string, @Body() body: SetFollowUpDto) {
    return this.followUps.setForDoctor(req.authUser!.id, bookingId, body.intervalDays ?? null, body.noteAr);
  }
}

/** The clinic's side: the follow-up of one visit, and the clinic's own list. */
@Controller('organizations')
@UseGuards(SessionAuthGuard)
export class ClinicFollowUpsController {
  constructor(private readonly followUps: VisitFollowUpsService) {}

  @Get(':organizationId/branches/:branchId/:bookingId/follow-up')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...FOLLOW_UP_ROLES)
  @Header('Cache-Control', 'no-store')
  read(
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
  ) {
    return this.followUps.forBooking(organizationId, branchId, bookingId);
  }

  @Put(':organizationId/branches/:branchId/:bookingId/follow-up')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...FOLLOW_UP_ROLES)
  @Header('Cache-Control', 'no-store')
  set(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
    @Body() body: SetFollowUpDto,
  ) {
    return this.followUps.setForClinic(req.authUser!.id, organizationId, branchId, bookingId, body.intervalDays ?? null, body.noteAr);
  }

  @Get(':organizationId/follow-ups')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...FOLLOW_UP_ROLES)
  @Header('Cache-Control', 'no-store')
  list(
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query('status') status?: string,
  ) {
    const filter = status === 'sent' ? 'sent' : status === 'cancelled' ? 'cancelled' : 'scheduled';
    return this.followUps.listForOrganization(organizationId, filter);
  }
}

/** His side: the switch lives with the other switches; the numbers, the words and the list live here. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage')
export class AdminFollowUpsController {
  constructor(private readonly followUps: VisitFollowUpsService) {}

  @Get('follow-up-settings')
  @Header('Cache-Control', 'no-store')
  settings() {
    return this.followUps.settingsForAdmin();
  }

  @Patch('follow-up-settings')
  @Header('Cache-Control', 'no-store')
  save(@Req() req: PlatformAdminRequest, @Body() body: FollowUpSettingsDto) {
    return this.followUps.saveSettings(req.platformAdmin!.id, body);
  }

  @Get('follow-ups')
  @Header('Cache-Control', 'no-store')
  list(@Query() query: FollowUpQueryDto) {
    return this.followUps.adminList({ status: query.status, organizationId: query.organizationId, page: query.page });
  }

  @Patch('follow-ups/:id')
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: AdminFollowUpUpdateDto) {
    return this.followUps.adminUpdate(req.platformAdmin!.id, id, body);
  }
}
