import { BookingService } from '../booking/booking.service';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { AdminLoginDto, AdminTotpLoginDto, TotpCodeDto } from './dto/admin-login.dto';
import { clientIp } from '../common/client-ip';
import { PaymentDestinationDto } from '../payments/payment-account.dto';
import { ReviewDto } from './dto/review.dto';
import { ListingReviewDto } from './dto/listing-review.dto';
import { ActivationDto } from './dto/activation.dto';
import { PlatformAdminAuthService } from './platform-admin-auth.service';
import { PlatformAdminReportingService } from './platform-admin-reporting.service';
import { AdminManageService } from './admin-manage.service';
import { InboundService } from '../inbound/inbound.service';
import { ReportsService } from '../reports/reports.service';
import { PlatformAdminGuard, PlatformAdminRequest, PLATFORM_ADMIN_COOKIE } from './platform-admin.guard';
import { cairoDayKey } from '@motobas/contracts';
import { systemMemory } from '../common/system-memory';

/** The calendar day the clinics are working in, as the day report expects it (YYYY-MM-DD, Africa/Cairo). */
@Controller('platform-admin')
export class PlatformAdminController {
  constructor(
    private readonly auth: PlatformAdminAuthService,
    private readonly reporting: PlatformAdminReportingService,
    private readonly manage: AdminManageService,
    private readonly inbound: InboundService,
    private readonly bookings: BookingService,
    private readonly reports: ReportsService,
  ) {}

  @Post('login')
  async login(@Body() body: AdminLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(body.email, body.password, clientIp(req));
    // Enrolled administrator: the password buys a challenge, not a session. No cookie is set until the code arrives.
    if (result.totpRequired) return { totpRequired: true, challenge: result.challenge, expiresAt: result.expiresAt.toISOString() };
    return this.finishLogin(result, req, res);
  }

  /** Step two of the sign-in: a code from the authenticator app, or one of the recovery codes. */
  @Post('login/totp')
  async loginTotp(@Body() body: AdminTotpLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const session = await this.auth.completeTotpLogin(body.challenge, body.code, clientIp(req));
    return this.finishLogin(session, req, res);
  }

  /** The session cookies and the body every successful sign-in answers with, whichever step finished it. */ private finishLogin(
    session: { token: string; expiresAt: Date; admin: { id: string; email: string; displayName: string } },
    req: Request,
    res: Response,
  ) {
    const csrfToken = randomBytes(32).toString('base64url');
    res.cookie('motobas_csrf', csrfToken, {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/api/v1/platform-admin',
      expires: session.expiresAt,
    });
    res.cookie(PLATFORM_ADMIN_COOKIE, session.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/api/v1/platform-admin',
      expires: session.expiresAt,
    });
    // Browser clients on another origin cannot read the API-scoped CSRF cookie, so it is also returned. Native apps get a bearer token.
    return {
      admin: session.admin,
      expiresAt: session.expiresAt.toISOString(),
      csrfToken,
      ...(req.get('x-client-type') === 'mobile' ? { accessToken: session.token } : {}),
    };
  }

  /**
   * What the instance is actually using: the reading the free 512 MB container cannot otherwise give.
   * Render keeps its memory graph behind paid compute, so the container's own cgroup is asked instead, next to the
   * API process's heap. Administrator-only, a few file reads, and nothing about the platform beyond its own memory.
   */
  @UseGuards(PlatformAdminGuard)
  @Get('system/memory')
  @Header('Cache-Control', 'no-store')
  instanceMemory() {
    return systemMemory();
  }

  /** The security log right now: failed logins, refusals, and whether any of it is over the alert thresholds. */
  @UseGuards(PlatformAdminGuard)
  @Get('security/status')
  @Header('Cache-Control', 'no-store')
  securityStatus(@Req() req: PlatformAdminRequest) {
    return this.auth.securityStatus(req.platformAdmin!.id);
  }

  /** Starts the second-factor enrolment: returns the secret as an otpauth:// URI to render as a QR code, once. */
  @UseGuards(PlatformAdminGuard)
  @Post('security/totp/start')
  startTotp(@Req() req: PlatformAdminRequest) {
    return this.auth.startTotpEnrolment(req.platformAdmin!.id);
  }

  /** The code proves the app works, so this is the moment the factor turns on and the recovery codes are issued. */
  @UseGuards(PlatformAdminGuard)
  @Post('security/totp/confirm')
  confirmTotp(@Req() req: PlatformAdminRequest, @Body() body: TotpCodeDto) {
    return this.auth.confirmTotpEnrolment(req.platformAdmin!.id, body.code);
  }

  @UseGuards(PlatformAdminGuard)
  @Post('security/totp/disable')
  disableTotp(@Req() req: PlatformAdminRequest, @Body() body: TotpCodeDto) {
    return this.auth.disableTotp(req.platformAdmin!.id, body.code);
  }

  @UseGuards(PlatformAdminGuard)
  @Post('security/recovery-codes')
  regenerateRecoveryCodes(@Req() req: PlatformAdminRequest, @Body() body: TotpCodeDto) {
    return this.auth.regenerateRecoveryCodes(req.platformAdmin!.id, body.code);
  }

  @UseGuards(PlatformAdminGuard)
  @Delete('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(
      (req.cookies?.[PLATFORM_ADMIN_COOKIE] as string | undefined) ?? /^Bearer (\S+)$/.exec(req.get('authorization') ?? '')?.[1],
    );
    res.clearCookie('motobas_csrf', {
      httpOnly: false,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/api/v1/platform-admin',
    });
    res.clearCookie(PLATFORM_ADMIN_COOKIE, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/api/v1/platform-admin',
    });
    return { success: true };
  }

  /** Day report and statistics across all clinics, or one clinic with ?organizationId=. Audited (counts only). */
  @Get('reports/day')
  @UseGuards(PlatformAdminGuard)
  reportDay(@Req() req: PlatformAdminRequest, @Query('date') date?: string, @Query('organizationId') organizationId?: string) {
    if (organizationId && !/^[0-9a-f-]{36}$/i.test(organizationId))
      throw new BadRequestException({ code: 'BOOKING_INVALID_ORGANIZATION', message: 'Invalid organization' });
    // Without a date this used to answer 400 while its sibling reports/analytics quietly defaults to the last 30 days.
    // The admin panel always sends a date, so the 400 only ever hit API callers, but a report that defaults to today
    // in the clinic's own timezone is the obvious behaviour and matches the rest of the surface.
    return this.bookings.dayReport({ organizationId }, date ?? cairoDayKey(), { type: 'ADMIN', id: req.platformAdmin!.id });
  }

  @Get('reports/analytics')
  @UseGuards(PlatformAdminGuard)
  reportAnalytics(
    @Req() req: PlatformAdminRequest,
    @Query('days') days?: string,
    @Query('organizationId') organizationId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    if (organizationId && !/^[0-9a-f-]{36}$/i.test(organizationId))
      throw new BadRequestException({ code: 'BOOKING_INVALID_ORGANIZATION', message: 'Invalid organization' });
    return this.bookings.analytics(
      { organizationId },
      days ? Number(days) : undefined,
      { type: 'ADMIN', id: req.platformAdmin!.id },
      { from, to },
    );
  }

  /** The hourly report across the whole platform, or narrowed to one facility, over a bounded window. */
  @Get('reports/hourly')
  @UseGuards(PlatformAdminGuard)
  reportHourly(
    @Req() req: PlatformAdminRequest,
    @Query('organizationId') organizationId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    if (organizationId && !/^[0-9a-f-]{36}$/i.test(organizationId))
      throw new BadRequestException({ code: 'BOOKING_INVALID_ORGANIZATION', message: 'Invalid organization' });
    return this.reports.hourly({ organizationId: organizationId || undefined }, { type: 'ADMIN', id: req.platformAdmin!.id }, { from, to });
  }

  @Get('health')
  @UseGuards(PlatformAdminGuard)
  health(@Req() req: PlatformAdminRequest) {
    return {
      authenticated: true,
      admin: req.platformAdmin,
      csrfToken: (req.cookies as Record<string, string> | undefined)?.motobas_csrf ?? null,
    };
  }

  /**
   * The panel's opening state in one answer.
   *
   * The panel opens with a session check, two banner counts, and the rows of the section he lands on. On the free
   * instance every one of those is a request the small CPU works through one at a time, and seven round trips cost
   * most of a second more than one that carries the same answers.
   *
   * Nothing here is new data. Each block is the answer the endpoint named beside it already gives, so the panel
   * renders from it unchanged, and every one of those endpoints still answers on its own for the sections that use it.
   *
   * `?view=manage` (the default) carries the rows the control panel opens on; `?view=review` carries the queues the
   * verification page opens on. One of the two, not both: a page should not pay for the queries of the page he is not
   * looking at.
   */
  @Get('opening')
  @UseGuards(PlatformAdminGuard)
  @Header('Cache-Control', 'no-store')
  async opening(@Req() req: PlatformAdminRequest, @Query('view') view?: string) {
    const admin = req.platformAdmin!;
    // Both waves start before either is awaited: the banners are two small reads, the rows are the section's own.
    const alerts = Promise.all([this.auth.securityStatus(admin.id), this.inbound.unread()]);
    const rows =
      view === 'review'
        ? Promise.all([this.reporting.dashboard(), this.reporting.reviewQueues(), this.reporting.branchCatalog('all')])
        : Promise.all([
            this.manage.listOrganizations(),
            this.manage.listPlaces(),
            this.manage.listMedicalServices(),
            this.manage.listDoctors(),
          ]);
    const [[security, inbox], row] = await Promise.all([alerts, rows]);
    const health = { authenticated: true, admin, csrfToken: (req.cookies as Record<string, string> | undefined)?.motobas_csrf ?? null };
    if (view === 'review') {
      return { health, alerts: { security, inbox }, review: { dashboard: row[0], queues: row[1], branches: row[2] } };
    }
    return {
      health,
      alerts: { security, inbox },
      manage: { organizations: row[0], places: row[1], medicalServices: row[2], doctors: row[3] },
    };
  }

  @Get('overview')
  @UseGuards(PlatformAdminGuard)
  overview(@Query('days') days?: string) {
    return this.reporting.overview(days ? Number(days) : 30);
  }

  /**
   * The change log. Filters are the ones the screen offers: what it touched, who did it, and a search that also
   * matches the name of the thing, so typing a clinic's name finds the rows that only hold its id.
   */
  @Get('audit-log')
  @UseGuards(PlatformAdminGuard)
  audit(
    @Query('limit') limit?: string,
    @Query('page') page?: string,
    @Query('type') type?: string,
    @Query('actor') actor?: string,
    @Query('q') q?: string,
    @Query('views') views?: string,
  ) {
    return this.reporting.auditLog({
      limit: limit ? Number(limit) : undefined,
      page: page ? Number(page) : undefined,
      type,
      actor,
      q,
      views: views === '1' || views === 'true',
    });
  }

  /** One entry in full, metadata included. The list never carries it; opening a row is the only way to read it. */
  @Get('audit-log/:id')
  @UseGuards(PlatformAdminGuard)
  auditEntry(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.reporting.auditEntry(id);
  }

  @Get('dashboard')
  @UseGuards(PlatformAdminGuard)
  dashboard() {
    return this.reporting.dashboard();
  }

  @Get('review-queues')
  @UseGuards(PlatformAdminGuard)
  queues() {
    return this.reporting.reviewQueues();
  }

  @Get('branches')
  @UseGuards(PlatformAdminGuard)
  branches(@Query('filter') filter?: string) {
    return this.reporting.branchCatalog(filter === 'inactive' ? 'inactive' : 'all');
  }

  @Post('organizations/:organizationId/review')
  @UseGuards(PlatformAdminGuard)
  reviewOrganization(@Req() req: PlatformAdminRequest, @Param('organizationId') id: string, @Body() body: ReviewDto) {
    return this.reporting.reviewOrganization(req.platformAdmin!.id, id, body.decision, body.reason);
  }

  @Get('payment-destinations')
  @UseGuards(PlatformAdminGuard)
  @Header('Cache-Control', 'no-store')
  paymentDestinations() {
    return this.reporting.paymentDestinations();
  }

  @Put('organizations/:organizationId/payment-destination')
  @UseGuards(PlatformAdminGuard)
  setPaymentDestination(
    @Req() req: PlatformAdminRequest,
    @Param('organizationId', new ParseUUIDPipe()) id: string,
    @Body() body: PaymentDestinationDto,
  ) {
    return this.reporting.setPaymentDestination(req.platformAdmin!.id, id, body.destination);
  }

  @Get('directory-listings')
  @UseGuards(PlatformAdminGuard)
  directoryListings(@Query('status') status?: string) {
    return this.reporting.directoryListings(status);
  }

  @Post('directory-listings/:id/review')
  @UseGuards(PlatformAdminGuard)
  reviewDirectoryListing(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: ListingReviewDto) {
    return this.reporting.reviewDirectoryListing(req.platformAdmin!.id, id, body.decision, body.reason);
  }

  @Post('doctors/:doctorId/review')
  @UseGuards(PlatformAdminGuard)
  reviewDoctor(@Req() req: PlatformAdminRequest, @Param('doctorId') id: string, @Body() body: ReviewDto) {
    return this.reporting.reviewDoctor(req.platformAdmin!.id, id, body.decision, body.reason);
  }

  @Post('organizations/:organizationId/branches/:branchId/activation')
  @UseGuards(PlatformAdminGuard)
  setBranchActive(
    @Req() req: PlatformAdminRequest,
    @Param('organizationId') orgId: string,
    @Param('branchId') branchId: string,
    @Body() body: ActivationDto,
  ) {
    return this.reporting.setBranchActive(req.platformAdmin!.id, orgId, branchId, body.active, body.reason);
  }

  @Post('organizations/:organizationId/branches/:branchId/services/:serviceId/activation')
  @UseGuards(PlatformAdminGuard)
  setServiceActive(
    @Req() req: PlatformAdminRequest,
    @Param('organizationId') orgId: string,
    @Param('branchId') branchId: string,
    @Param('serviceId') serviceId: string,
    @Body() body: ActivationDto,
  ) {
    return this.reporting.setServiceActive(req.platformAdmin!.id, orgId, branchId, serviceId, body.active, body.reason);
  }
}
