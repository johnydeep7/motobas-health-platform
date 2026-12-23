import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { OrganizationRoles } from '../auth/guards/organization-roles.decorator';
import { PatientService } from './patient.service';
import { PatientEntryService } from './patient-entry.service';

/**
 * The clinic's side of «حساب المريض»: the desk confirms that the number on a visit belongs to the person in front of
 * it. Two answers, no record: this controller can say whether a number is confirmed and confirm it, and it can never
 * read another clinic's visit or note. Reception holds it because reception is the desk the patient stands at; the
 * owner and the manager hold it too, and only they can take a confirmation back.
 */
@Controller('organizations')
@UseGuards(SessionAuthGuard)
export class PatientClinicController {
  constructor(
    private readonly patients: PatientService,
    private readonly entry: PatientEntryService,
  ) {}

  /** Does this number have an account, and is it confirmed. `canConfirm` is true only for a number this branch served. */
  @Get(':organizationId/branches/:branchId/patient-account')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'RECEPTION', 'DOCTOR')
  lookup(
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Query('phone') phone?: string,
  ) {
    if (!phone) throw new BadRequestException('اكتب رقم المريض.');
    return this.patients.lookupForClinic({ organizationId, branchId }, phone);
  }

  /**
   * The confirmation itself. The body names the visit the patient is standing on, so the number comes off the booking
   * and never off something typed from memory.
   */
  @Post(':organizationId/branches/:branchId/patient-account/verify')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'RECEPTION')
  verify(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() body: { bookingId?: string; phone?: string },
  ) {
    return this.patients.verifyForClinic(req.authUser!.id, { organizationId, branchId }, body ?? {});
  }

  /**
   * «نسيت كلمة المرور»: the desk hands the patient a fresh temporary password. Same rule as the confirmation — a number
   * this branch actually served, with the patient in front of it — and the password is answered once, never stored.
   */
  @Post(':organizationId/branches/:branchId/patient-account/reset-password')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'RECEPTION')
  resetPassword(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() body: { bookingId?: string; phone?: string },
  ) {
    return this.patients.resetPasswordForClinic(req.authUser!.id, { organizationId, branchId }, body ?? {});
  }

  /**
   * «كود من العيادة»: the six digits reception shows for the booking in front of it, and the QR that carries them.
   *
   * This is the only way a number is opened for the first time, and it is reception's because reception is the only place
   * a person who can see the patient confirms that the number is theirs. The number comes off the booking, never off a
   * field somebody typed, and the code expires. Nothing here returns a note: the screen names the patient, the time and
   * the digits.
   */
  @Post(':organizationId/branches/:branchId/patient-code')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'RECEPTION')
  issueCode(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Body() body: { bookingId?: string },
  ) {
    return this.entry.issueClinicCode({ organizationId, branchId, bookingId: body.bookingId ?? '', actorUserId: req.authUser!.id });
  }

  /** Taking a confirmation back: the desk confirmed the wrong person, or the number changed hands. */
  @Delete(':organizationId/branches/:branchId/patient-account/verify')
  @UseGuards(OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER')
  unverify(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Query('phone') phone?: string,
  ) {
    if (!phone) throw new BadRequestException('اكتب رقم المريض.');
    return this.patients.unverifyForClinic(req.authUser!.id, { organizationId, branchId }, { phone });
  }
}
