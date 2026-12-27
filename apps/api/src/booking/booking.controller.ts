import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { CreateBookingDto, StaffCreateBookingDto } from './create-booking.dto';
import { BookingAbuseGuard, BookingTier } from './booking-abuse.guard';
import { issueChallenge } from './booking-challenge';
import { BookingService } from './booking.service';
import { RejectBookingCodeDto, VerifyBookingCodeDto } from '../booking-codes/booking-codes.dto';
import { ReportSettingsService } from '../report-settings/report-settings.service';
import { UpdateReportSwitchesDto } from '../report-settings/report-settings.dto';
import {
  CancelBookingDto,
  ConfirmBookingDto,
  PublicCancelBookingDto,
  PublicManageBookingDto,
  PublicRescheduleBookingDto,
  RescheduleBookingDto,
} from './booking-lifecycle.dto';
import { SessionAuthGuard, AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { OrganizationRoles } from '../auth/guards/organization-roles.decorator';
import { ReportsService } from '../reports/reports.service';

/**
 * «تاريخ الميلاد» و«النوع» for one visit, sent by the desk from «شاشة اليوم».
 *
 * Both are optional and both are checked in the service, which answers a short Arabic message for a date that cannot be
 * a birth date. An empty string clears a field; leaving it out leaves the stored value alone.
 */
class PatientDetailsDto {
  @IsOptional() @IsString() @MaxLength(10) birthDate?: string;
  @IsOptional() @IsString() @MaxLength(10) gender?: string;
}

/** What a patient says about a visit, from their own tracking page. */
class ReviewBookingDto {
  @IsString() @MaxLength(20) publicReference!: string;
  @IsString() @MaxLength(100) manageToken!: string;
  @IsInt() @Min(1) @Max(5) rating!: number;
  @IsOptional() @IsString() @MaxLength(600) comment?: string;
}

/** «دورك»: the tracking page asks where its own booking stands right now. Same two things a lookup takes. */
class QueueTurnDto {
  @IsString() @MaxLength(20) publicReference!: string;
  @IsString() @MaxLength(100) manageToken!: string;
}

/** A name and a phone for a day that is full: the first slot that frees up on that day goes to them. */
class WaitlistJoinDto {
  @IsUUID() branchServiceId!: string;
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) dayKey!: string;
  @IsString() @MinLength(2) @MaxLength(120) patientName!: string;
  @IsString() @MinLength(8) @MaxLength(20) patientPhone!: string;
  @IsOptional() consentAccepted?: boolean;
  @IsOptional() @IsString() consentVersion?: string;
}

/** Reception hands a booking to another doctor of the same branch. An empty value leaves it with no doctor. */
class ReassignDoctorDto {
  @IsOptional() @IsUUID() doctorId?: string | null;
}

@Controller('bookings')
export class BookingController {
  constructor(
    private readonly bookings: BookingService,
    private readonly reports: ReportsService,
    private readonly reportSettings: ReportSettingsService,
  ) {}

  /**
   * The booking page's silent challenge: signed, short lived, single use, checked with one HMAC and one hash.
   * No table, no account and no outside service, which is why it can be handed out to every visitor for free.
   */
  @Get('challenge')
  @Header('Cache-Control', 'no-store')
  challenge() {
    return issueChallenge();
  }

  /**
   * The booking notice, before there is any booking: the words the patient is asked to agree to. Public and free, like
   * the challenge, and served from the same constant the agreement is stored with, so page and record cannot drift.
   */
  @Get('consent')
  @Header('Cache-Control', 'no-store')
  consentNotice() {
    return this.bookings.consentNotice();
  }

  /**
   * The clinic's waiting screen and the QR at its door: today's list at one branch, masked to a first name and a
   * letter. Public because a wall screen has no account, and read-only because nothing on it is a change.
   */
  @Get('queue/:branchId')
  @Header('Cache-Control', 'no-store')
  publicQueue(@Param('branchId', new ParseUUIDPipe()) branchId: string) {
    return this.bookings.publicQueue(branchId);
  }

  /**
   * «دورك دلوقتي»: the patient's own place in the clinic's live queue, read from their tracking page every few seconds
   * while they wait. Public like the tracking page itself, and answered only with the token that page already holds.
   */
  @Post('manage/queue')
  // A read that happens to be a POST because it carries the token: 200, not «created».
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  queueTurn(@Body() body: QueueTurnDto) {
    return this.bookings.patientQueue(body.publicReference, body.manageToken);
  }

  /**
   * «قايمة الانتظار»: a patient asks for a day that is full. Free and accountless, like the booking itself: the clinic
   * gets a name and a phone, and the first slot that frees up on that day becomes their request.
   */
  @Post('waitlist')
  @Header('Cache-Control', 'no-store')
  joinWaitlist(@Body() body: WaitlistJoinDto) {
    return this.bookings.joinWaitlist(body);
  }

  @Post()
  @UseGuards(BookingAbuseGuard)
  @Header('Cache-Control', 'no-store')
  create(
    @Body() body: CreateBookingDto,
    @Req() req: { bookingTier?: BookingTier },
    @Headers('idempotency-key') headerKey?: string,
    @Headers('x-client-app') clientApp?: string,
  ) {
    // The guard already spent the Turnstile token. It is not part of a booking, so it never reaches the service.
    delete (body as { turnstileToken?: string }).turnstileToken;
    return this.bookings.create({
      ...body,
      idempotencyKey: this.resolveIdempotencyKey(headerKey ?? body.idempotencyKey),
      clientTier: req.bookingTier,
      clientApp,
    });
  }

  @Post('manage/lookup')
  @Header('Cache-Control', 'no-store')
  manageLookup(@Body() body: PublicManageBookingDto) {
    return this.bookings.lookupPublic(body.publicReference, body.manageToken);
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER')
  @Post('organizations/:organizationId/branches/:branchId/services/:serviceId/online-payment')
  setOnlinePayment(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('serviceId', new ParseUUIDPipe()) serviceId: string,
    @Body() body: { enabled?: boolean },
  ) {
    return this.bookings.setOnlinePayment(organizationId, branchId, serviceId, body?.enabled === true, req.authUser!.id);
  }

  /**
   * «سجل الزيارات»: the one visit the caller proved, and the doctor's note on it. Opened with the pair they already
   * hold - this booking's reference and its management code - never with a phone number on its own.
   */
  @Post('manage/visits')
  @Header('Cache-Control', 'no-store')
  manageVisits(@Body() body: PublicManageBookingDto) {
    return this.bookings.visitLog(body.publicReference, body.manageToken);
  }

  /**
   * «كود واتساب»: the patient asks for a new code from their own management link — the one place that proves the booking
   * is theirs. The digits are in the answer, and nowhere else afterwards.
   */
  @Post('manage/code')
  @Header('Cache-Control', 'no-store')
  manageCode(@Body() body: PublicManageBookingDto) {
    return this.bookings.resendBookingCode(body.publicReference, body.manageToken);
  }

  @Post('manage/reschedule')
  @Header('Cache-Control', 'no-store')
  manageReschedule(@Body() body: PublicRescheduleBookingDto) {
    return this.bookings.reschedulePublic(body.publicReference, body.manageToken, body.slotId);
  }

  @Post('manage/cancel')
  @Header('Cache-Control', 'no-store')
  manageCancel(@Body() body: PublicCancelBookingDto) {
    return this.bookings.cancelPublic(body.publicReference, body.manageToken, body.reason);
  }

  /**
   * The patient wipes their own details off a booking, with the same management token that lets them see and cancel
   * it. The appointment stays on the clinic's day, without a name or a number. Documented in docs/MOBILE-CLIENT.md.
   */
  @Post('manage/erase')
  @Header('Cache-Control', 'no-store')
  manageErase(@Body() body: PublicManageBookingDto) {
    return this.bookings.erasePublic(body.publicReference, body.manageToken);
  }

  /**
   * The patient rates the visit from the same page that shows the booking, with the same management token. No account,
   * no app, and only after the visit has happened.
   */
  @Post('manage/review')
  @Header('Cache-Control', 'no-store')
  manageReview(@Body() body: ReviewBookingDto) {
    return this.bookings.submitReview(body.publicReference, body.manageToken, body.rating, body.comment);
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'RECEPTION')
  @Post('organizations/:organizationId/branches/:branchId/phone-booking')
  phoneBooking(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Body() body: StaffCreateBookingDto,
    @Headers('idempotency-key') headerKey?: string,
  ) {
    return this.bookings.createForStaff(
      organizationId,
      branchId,
      { ...body, idempotencyKey: this.resolveIdempotencyKey(headerKey ?? body.idempotencyKey) },
      req.authUser!.id,
    );
  }

  /**
   * A caller that keeps one key per booking attempt (the web app and the patient app do) still sends its own key,
   * so a retry cannot double-book. A caller with no cryptographic random source, such as the staff app on React
   * Native, sends none and the API issues the key here instead of the client reaching for Math.random (Sonar S2245).
   */
  private resolveIdempotencyKey(provided?: string): string {
    const key = provided?.trim() || randomUUID();
    if (!/^[A-Za-z0-9._:-]{16,128}$/.test(key))
      throw new BadRequestException({
        code: 'BOOKING_IDEMPOTENCY_KEY_INVALID',
        message: 'Idempotency-Key must contain 16–128 safe characters',
      });
    return key;
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION')
  @Post('organizations/:organizationId/branches/:branchId/:bookingId/confirm')
  confirm(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('bookingId') bookingId: string,
    @Body() body: ConfirmBookingDto,
  ) {
    return this.bookings.confirm(organizationId, branchId, bookingId, body.slotId, req.authUser!.id, body.reason);
  }

  /** «وصل» on the reception's day screen: the patient is in the waiting room. */
  /**
   * The desk confirms the code the patient sent to the clinic's WhatsApp. Typing the digits is the proof that the message
   * arrived from the patient's own number, so it is the desk that types them, not the patient.
   */
  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION')
  @Post('organizations/:organizationId/branches/:branchId/:bookingId/verify-code')
  verifyCode(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('bookingId') bookingId: string,
    @Body() body: VerifyBookingCodeDto,
  ) {
    return this.bookings.verifyBookingCode(organizationId, branchId, bookingId, body.code, req.authUser!.id);
  }

  /** The desk says the message never came: the booking is cancelled with the reason, and the slot goes back. */
  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'RECEPTION')
  @Post('organizations/:organizationId/branches/:branchId/:bookingId/reject-code')
  rejectCode(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('bookingId') bookingId: string,
    @Body() body: RejectBookingCodeDto,
  ) {
    return this.bookings.rejectBookingCode(organizationId, branchId, bookingId, body?.reason, req.authUser!.id);
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION')
  @Post('organizations/:organizationId/branches/:branchId/:bookingId/check-in')
  checkIn(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('bookingId') bookingId: string,
  ) {
    return this.bookings.checkIn(organizationId, branchId, bookingId, req.authUser!.id);
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION')
  @Post('organizations/:organizationId/branches/:branchId/:bookingId/complete')
  complete(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('bookingId') bookingId: string,
  ) {
    return this.bookings.closeVisit(organizationId, branchId, bookingId, 'COMPLETED', req.authUser!.id);
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION')
  @Post('organizations/:organizationId/branches/:branchId/:bookingId/no-show')
  noShow(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('bookingId') bookingId: string,
  ) {
    return this.bookings.closeVisit(organizationId, branchId, bookingId, 'NO_SHOW', req.authUser!.id);
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION')
  @Post('organizations/:organizationId/branches/:branchId/:bookingId/cancel')
  cancel(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('bookingId') bookingId: string,
    @Body() body: CancelBookingDto,
  ) {
    return this.bookings.cancelForStaff(organizationId, branchId, bookingId, req.authUser!.id, body.reason);
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION')
  @Post('organizations/:organizationId/branches/:branchId/:bookingId/reschedule')
  reschedule(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('bookingId') bookingId: string,
    @Body() body: RescheduleBookingDto,
  ) {
    return this.bookings.reschedule(organizationId, branchId, bookingId, body.slotId, req.authUser!.id, body.reason);
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'RECEPTION')
  @Header('Cache-Control', 'no-store')
  @Post('organizations/:organizationId/branches/:branchId/:bookingId/reissue-token')
  reissueToken(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('bookingId') bookingId: string,
  ) {
    return this.bookings.reissueManageToken(organizationId, branchId, bookingId, req.authUser!.id);
  }

  /**
   * Reception moves the visit to another doctor of the branch, from the same booking row. The appointment and its slot
   * do not move; only who sees the patient.
   */
  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'RECEPTION')
  @Patch('organizations/:organizationId/branches/:branchId/:bookingId/doctor')
  reassignDoctor(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
    @Body() body: ReassignDoctorDto,
  ) {
    return this.bookings.reassignDoctor(organizationId, branchId, bookingId, body?.doctorId ?? null, req.authUser!.id);
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION')
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/branches/:branchId')
  list(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
  ) {
    return this.bookings.listForStaff(organizationId, branchId, req.authUser!, {
      status,
      from,
      to,
      limit: limit ? Number(limit) : undefined,
    });
  }

  /**
   * The exact notice the patient agreed to on this booking: the version, the text as it was on screen, and when they
   * agreed. A staff phone booking has none, and says so. Read-only, and only for the clinic that owns the booking.
   */
  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION')
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/branches/:branchId/:bookingId/consent')
  consent(
    @Param('organizationId') organizationId: string,
    @Param('branchId') branchId: string,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
  ) {
    return this.bookings.consentForStaff(organizationId, branchId, bookingId);
  }

  /**
   * The desk's live board: today at this branch with every status, refreshed by the screen itself. Same guards as the
   * day view it sits beside, because it shows the same patients.
   */
  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION')
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/branches/:branchId/queue')
  deskQueue(
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
  ) {
    return this.bookings.deskQueue(organizationId, branchId);
  }

  /** A clinic branch: one day, counts and full details. A doctor-only member sees only their own patients. */
  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION')
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/branches/:branchId/day')
  dayBranch(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Query('date') date: string,
  ) {
    const roles = req
      .authUser!.memberships.filter((m) => m.organizationId === organizationId && (m.branchId === null || m.branchId === branchId))
      .map((m) => m.role);
    const doctorOnly = roles.includes('DOCTOR') && !roles.some((r) => ['OWNER', 'MANAGER', 'RECEPTION'].includes(r));
    return this.bookings.dayReport({ organizationId, branchId, doctorUserId: doctorOnly ? req.authUser!.id : undefined }, date, {
      type: 'USER',
      id: req.authUser!.id,
    });
  }

  /**
   * The reports this clinic's screen shows: the owner's list is the ceiling, the clinic's own list is what it hid on
   * top, and `locked` names the ones closed from above. The list belongs to the clinic, not to one branch, so a
   * member attached to a branch uses it too: most clinic owners sit on the main branch.
   */
  @UseGuards(SessionAuthGuard)
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/report-switches')
  reportSwitches(@Req() req: AuthenticatedRequest, @Param('organizationId', new ParseUUIDPipe()) organizationId: string) {
    this.requireClinicRole(req, organizationId, ['OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION']);
    return this.reportSettings.readForOrganization(organizationId);
  }

  /** The clinic hiding reports from its own screen. It can only hide what the owner left available. */
  @UseGuards(SessionAuthGuard)
  @Header('Cache-Control', 'no-store')
  @Patch('organizations/:organizationId/report-switches')
  saveReportSwitches(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() body: UpdateReportSwitchesDto,
  ) {
    this.requireClinicRole(req, organizationId, ['OWNER', 'MANAGER']);
    return this.reportSettings.updateForOrganization(organizationId, body.hidden);
  }

  /** A role in this clinic at any branch: the report list is the clinic's, so a branch member is not shut out of it. */
  private requireClinicRole(req: AuthenticatedRequest, organizationId: string, roles: string[]) {
    const allowed = (req.authUser?.memberships ?? []).some((m) => m.organizationId === organizationId && roles.includes(m.role));
    if (!allowed) throw new ForbiddenException('مش من حقك تشوف أو تعدّل تقارير العيادة دي.');
  }

  /**
   * The labels a doctor can put on a visit («وسم التشخيص»): the owner's list, active ones, in his order. Read by the
   * whole facility because the doctor's screen is where it is used.
   */
  @UseGuards(SessionAuthGuard)
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/diagnosis-tags')
  diagnosisTags(@Req() req: AuthenticatedRequest, @Param('organizationId', new ParseUUIDPipe()) organizationId: string) {
    this.requireClinicRole(req, organizationId, ['OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION']);
    return this.bookings.diagnosisTags(organizationId);
  }

  /**
   * «تاريخ الميلاد» و«النوع» written by the desk on one visit, straight from «شاشة اليوم».
   *
   * Reception is the one who meets the patient, so reception may write it, and so may the doctor, the manager and the
   * owner. The visit must belong to the branch named in the path; another clinic's visit answers 404, never 403, so a
   * booking id alone tells nobody whether it exists.
   */
  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'RECEPTION', 'DOCTOR')
  @Header('Cache-Control', 'no-store')
  @Patch('organizations/:organizationId/branches/:branchId/:bookingId/patient-details')
  savePatientDetails(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('bookingId', new ParseUUIDPipe()) bookingId: string,
    @Body() body: PatientDetailsDto,
  ) {
    return this.bookings.setPatientDetails(
      organizationId,
      branchId,
      bookingId,
      { birthDate: body.birthDate, gender: body.gender },
      req.authUser!.id,
    );
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER')
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/day')
  dayClinic(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query('date') date: string,
  ) {
    return this.bookings.dayReport({ organizationId }, date, { type: 'USER', id: req.authUser!.id });
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION')
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/branches/:branchId/analytics')
  analyticsBranch(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Query('days') days?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const roles = req
      .authUser!.memberships.filter((m) => m.organizationId === organizationId && (m.branchId === null || m.branchId === branchId))
      .map((m) => m.role);
    const doctorOnly = roles.includes('DOCTOR') && !roles.some((r) => ['OWNER', 'MANAGER', 'RECEPTION'].includes(r));
    return this.bookings.analytics(
      { organizationId, branchId, doctorUserId: doctorOnly ? req.authUser!.id : undefined },
      days ? Number(days) : undefined,
      { type: 'USER', id: req.authUser!.id },
      { from, to },
    );
  }

  /** The hourly report for one branch: the bookings it already holds, grouped by hour, over a bounded window. */
  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER')
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/branches/:branchId/reports/hourly')
  hourlyBranch(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reports.hourly({ organizationId, branchId }, { type: 'USER', id: req.authUser!.id }, { from, to });
  }

  /**
   * «التقارير»: the branch's visits, narrowed by the search, the age range and the diagnosis tag.
   *
   * The owner and the manager read it, like the hourly report; a doctor's own patients are already on his own page. The
   * answer is computed from the visits that happened, so a cancelled booking or a no-show never lands in a number.
   */
  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER')
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/branches/:branchId/reports/patients')
  patientReportBranch(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Query() query: Record<string, string>,
  ) {
    return this.reports.patientReport({ organizationId, branchId }, { type: 'USER', id: req.authUser!.id }, query);
  }

  /** The hourly report for a whole facility, across its branches. */
  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER')
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/reports/hourly')
  hourlyClinic(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reports.hourly({ organizationId }, { type: 'USER', id: req.authUser!.id }, { from, to });
  }

  /** The same report for a whole facility, across its branches. */
  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER')
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/reports/patients')
  patientReportClinic(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query() query: Record<string, string>,
  ) {
    return this.reports.patientReport({ organizationId }, { type: 'USER', id: req.authUser!.id }, query);
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER', 'MANAGER')
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/analytics')
  analyticsClinic(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Query('days') days?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.bookings.analytics(
      { organizationId },
      days ? Number(days) : undefined,
      { type: 'USER', id: req.authUser!.id },
      { from, to },
    );
  }
}
