import { Body, Controller, Delete, Get, Header, Post, Put, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { clientIp } from '../common/client-ip';
import { SessionAuthGuard, AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import { AuthService } from '../auth/auth.service';
import { PatientService } from './patient.service';
import { MedicalRecordService } from '../medical-record/medical-record.service';
import { SaveMedicalRecordDto } from '../medical-record/medical-record.dto';

const COOKIE_NAME = 'motobas_session';

/**
 * «حساب المريض»: the optional account a patient opens for themselves, and the record it shows once a clinic has
 * confirmed their number. Booking without an account is untouched: nothing here is on the booking path.
 */
@Controller('patient')
export class PatientController {
  constructor(
    private readonly patients: PatientService,
    private readonly medical: MedicalRecordService,
    private readonly auth: AuthService,
  ) {}

  // `GET /patient/status` belongs to PatientEntryController now: one answer for the page, from the service that owns the
  // door. A second handler for the same path only ever served whichever controller Nest registered first.

  /** Opening an account signs the person in straight away: one step, not two. */
  @Post('register')
  @Header('Cache-Control', 'no-store')
  async register(
    @Body() body: { fullName?: string; phone?: string; password?: string; consentAccepted?: boolean },
    @Res({ passthrough: true }) res: Response,
  ) {
    const created = await this.patients.register(body);
    const session = await this.auth.sessionForUser(created.userId);
    return { user: session.user, ...this.attachCookies(res, session.token, session.expiresAt) };
  }

  @Post('login')
  @Header('Cache-Control', 'no-store')
  async login(@Body() body: { phone?: string; password?: string }, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const session = await this.patients.login(body.phone ?? '', body.password ?? '', clientIp(req));
    return { user: session.user, ...this.attachCookies(res, session.token, session.expiresAt) };
  }

  @UseGuards(SessionAuthGuard)
  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@Req() req: AuthenticatedRequest) {
    return this.patients.me(req.authUser!.id);
  }

  @UseGuards(SessionAuthGuard)
  @Get('record')
  @Header('Cache-Control', 'no-store')
  record(@Req() req: AuthenticatedRequest) {
    return this.patients.record(req.authUser!.id);
  }

  /**
   * «الملف الطبي»: what this patient wrote about their own health — blood type, allergies, long-term conditions and the
   * rest of the owner's questions. It is theirs to fill and theirs to read; a doctor reaches it only through a visit of
   * his own, and reception never reaches it at all.
   */
  @UseGuards(SessionAuthGuard)
  @Get('medical-record')
  @Header('Cache-Control', 'no-store')
  medicalRecord(@Req() req: AuthenticatedRequest) {
    return this.medical.patientRecord(req.authUser!.id);
  }

  @UseGuards(SessionAuthGuard)
  @Put('medical-record')
  @Header('Cache-Control', 'no-store')
  saveMedicalRecord(@Req() req: AuthenticatedRequest, @Body() body: SaveMedicalRecordDto) {
    return this.medical.savePatientRecord(req.authUser!.id, body ?? { values: {} });
  }

  /** Closing the account. The visits stay with the clinics that recorded them; this removes the login. */
  @UseGuards(SessionAuthGuard)
  @Delete('account')
  @Header('Cache-Control', 'no-store')
  async deleteAccount(@Req() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Response) {
    const result = await this.patients.deleteOwnAccount(req.authUser!.id);
    res.clearCookie(COOKIE_NAME, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/v1' });
    res.clearCookie('motobas_csrf', { httpOnly: false, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/v1' });
    return result;
  }

  /**
   * The same two cookies the staff login sets, because it is the same session: the patient's own page reads the
   * cookie, and the CSRF token comes back in the body for a page that cannot read the API-scoped cookie itself.
   */
  private attachCookies(res: Response, token: string, expiresAt: Date) {
    const csrfToken = randomBytes(32).toString('base64url');
    res.cookie('motobas_csrf', csrfToken, {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/v1',
      expires: expiresAt,
    });
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/v1',
      expires: expiresAt,
    });
    return { csrfToken, expiresAt: expiresAt.toISOString() };
  }
}
