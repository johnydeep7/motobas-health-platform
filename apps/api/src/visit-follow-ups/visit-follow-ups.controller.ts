import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Put, Query, Req, UseGuards } from '@nestjs/common';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { OrganizationRoles } from '../auth/guards/organization-roles.decorator';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { VisitFollowUpsService } from './visit-follow-ups.service';
import {
  AdminFollowUpUpdateDto,
  FollowUpQueryDto,
  FollowUpSettingsDto,
  ManagedFollowUpDto,
  SetFollowUpDto,
} from './visit-follow-ups.dto';

/** Who may put a reminder on a visit: the doctor who saw the patient, and the desk that runs the visit. */
const FOLLOW_UP_ROLES = ['OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION'];

/** The clinic's door: one visit's reminder, the clinic's list, and the manager's filter. */
@Controller('organizations')
@UseGuards(SessionAuthGuard)
export class ClinicFollowUpsController {
  constructor(private readonly followUps: VisitFollowUpsService) {}

  @Get(':organizationId/branches/:branchId/bookings/:bookingId/follow-up')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...FOLLOW_UP_ROLES)
  @Header('Cache-Control', 'no-store')
  forBooking(
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
  ) {
    return this.followUps.forBooking(organizationId, branchId, bookingId);
  }

  @Put(':organizationId/branches/:branchId/bookings/:bookingId/follow-up')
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
    const days = body.intervalDays === null || body.intervalDays === undefined ? null : Number(body.intervalDays);
    return this.followUps.set(req.authUser!.id, organizationId, branchId, bookingId, days, body.noteAr);
  }

  @Delete(':organizationId/branches/:branchId/bookings/:bookingId/follow-up')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...FOLLOW_UP_ROLES)
  @Header('Cache-Control', 'no-store')
  cancel(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
  ) {
    return this.followUps.cancel(req.authUser!.id, organizationId, branchId, bookingId, 'اتلغى من شاشة العيادة');
  }

  @Get(':organizationId/branches/:branchId/follow-ups')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...FOLLOW_UP_ROLES)
  @Header('Cache-Control', 'no-store')
  list(
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Query() query: FollowUpQueryDto,
  ) {
    const filter = query.status === 'sent' ? 'sent' : query.status === 'cancelled' ? 'cancelled' : 'scheduled';
    return this.followUps.listForOrganization(organizationId, branchId, filter);
  }
}

/** The owner's door: every reminder, the numbers and the words. */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage')
export class AdminFollowUpsController {
  constructor(private readonly followUps: VisitFollowUpsService) {}

  @Get('follow-ups')
  @Header('Cache-Control', 'no-store')
  list(@Query() query: FollowUpQueryDto) {
    return this.followUps.adminList(query);
  }

  @Patch('follow-ups/:id')
  @Header('Cache-Control', 'no-store')
  update(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: AdminFollowUpUpdateDto) {
    return this.followUps.adminUpdate(req.platformAdmin!.id, id, body);
  }

  @Get('follow-up-settings')
  @Header('Cache-Control', 'no-store')
  settings() {
    return this.followUps.settingsForAdmin();
  }

  @Patch('follow-up-settings')
  @Header('Cache-Control', 'no-store')
  saveSettings(@Req() req: PlatformAdminRequest, @Body() body: FollowUpSettingsDto) {
    return this.followUps.saveSettings(req.platformAdmin!.id, body);
  }
}

/** The patient's door: their own reminder, read and cancelled with the pair their page already asked for. */
@Controller('public/patient-follow-up')
export class PatientFollowUpsController {
  constructor(private readonly followUps: VisitFollowUpsService) {}

  @Get('config')
  @Header('Cache-Control', 'no-store')
  config() {
    return { enabled: true };
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  read(@Body() body: ManagedFollowUpDto) {
    return this.followUps.forPatient(body.publicReference, body.manageToken);
  }

  @Put('cancel')
  @Header('Cache-Control', 'no-store')
  cancel(@Body() body: ManagedFollowUpDto) {
    return this.followUps.cancelForPatient(body.publicReference, body.manageToken);
  }
}
