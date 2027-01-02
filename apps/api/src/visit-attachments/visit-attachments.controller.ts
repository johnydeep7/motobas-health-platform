import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { OrganizationRoles } from '../auth/guards/organization-roles.decorator';
import { VisitAttachmentsService } from './visit-attachments.service';
import {
  DeleteVisitAttachmentDto,
  ManagedAttachmentFileDto,
  ManagedAttachmentsDto,
  UploadVisitAttachmentDto,
} from './visit-attachments.dto';

/** Who may file a visit document: the doctor who saw the patient, and the desk that runs the visit. */
const ATTACHMENT_ROLES = ['OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION'];

/**
 * The clinic's side: one visit's files, an upload, a download and a removal. Every route is the clinic's own session,
 * scoped to its own branch and its own booking, and the service refuses the request when the clinic's switch is closed.
 */
@Controller('organizations')
@UseGuards(SessionAuthGuard)
export class VisitAttachmentsStaffController {
  constructor(private readonly attachments: VisitAttachmentsService) {}

  @Get(':organizationId/branches/:branchId/bookings/:bookingId/attachments')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...ATTACHMENT_ROLES)
  @Header('Cache-Control', 'no-store')
  list(
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
  ) {
    return this.attachments.listForStaff(organizationId, branchId, bookingId);
  }

  @Post(':organizationId/branches/:branchId/bookings/:bookingId/attachments')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...ATTACHMENT_ROLES)
  @Header('Cache-Control', 'no-store')
  upload(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
    @Body() body: UploadVisitAttachmentDto,
  ) {
    return this.attachments.upload(req.authUser!.id, organizationId, branchId, bookingId, body);
  }

  /** The bytes come back in the answer, so the file never has a URL a browser could keep or a person forward. */
  @Post(':organizationId/branches/:branchId/bookings/:bookingId/attachments/:attachmentId/file')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...ATTACHMENT_ROLES)
  @Header('Cache-Control', 'no-store')
  file(
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
    @Param('attachmentId', new ParseUUIDPipe()) attachmentId: string,
  ) {
    return this.attachments.fileForStaff(organizationId, branchId, bookingId, attachmentId);
  }

  @Delete(':organizationId/branches/:branchId/bookings/:bookingId/attachments/:attachmentId')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles(...ATTACHMENT_ROLES)
  @Header('Cache-Control', 'no-store')
  remove(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
    @Param('attachmentId', new ParseUUIDPipe()) attachmentId: string,
    @Body() body: DeleteVisitAttachmentDto,
  ) {
    return this.attachments.remove(req.authUser!.id, organizationId, branchId, bookingId, attachmentId, body.reason);
  }
}

/**
 * The patient's side: their own visit's files, opened by the booking's reference and management code — the same pair
 * the manage page already asks for. No account, no session, and no URL that carries the code.
 */
@Controller('public/patient-visit-attachments')
export class VisitAttachmentsPatientController {
  constructor(private readonly attachments: VisitAttachmentsService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  list(@Body() body: ManagedAttachmentsDto) {
    return this.attachments.listForPatient(body.publicReference, body.manageToken);
  }

  @Post('file')
  @Header('Cache-Control', 'no-store')
  file(@Body() body: ManagedAttachmentFileDto) {
    return this.attachments.fileForPatient(body.publicReference, body.manageToken, body.attachmentId);
  }

  /** The patient gives the agreement on their own page. */
  @Post('consent')
  @Header('Cache-Control', 'no-store')
  consent(@Body() body: ManagedAttachmentsDto) {
    return this.attachments.acceptConsent(body.publicReference, body.manageToken);
  }

  /** The patient takes it back, and the files go with it. */
  @Post('withdraw')
  @Header('Cache-Control', 'no-store')
  withdraw(@Body() body: ManagedAttachmentsDto) {
    return this.attachments.withdrawConsent(body.publicReference, body.manageToken);
  }
}
