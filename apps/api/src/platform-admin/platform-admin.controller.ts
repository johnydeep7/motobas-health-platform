import { BookingService } from '../booking/booking.service';
import { BadRequestException, Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomBytes } from 'node:crypto';
import { AdminLoginDto } from './dto/admin-login.dto';
import { PaymentDestinationDto } from '../payments/payment-account.dto';
import { ReviewDto } from './dto/review.dto';
import { ListingReviewDto } from './dto/listing-review.dto';
import { ActivationDto } from './dto/activation.dto';
import { PlatformAdminService } from './platform-admin.service';
import { PlatformAdminGuard, PlatformAdminRequest, PLATFORM_ADMIN_COOKIE } from './platform-admin.guard';

@Controller('platform-admin')
export class PlatformAdminController {
  constructor(private readonly service: PlatformAdminService, private readonly bookings: BookingService) {}

  @Post('login')
  async login(@Body() body: AdminLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const session = await this.service.login(body.email, body.password);
    const csrfToken = randomBytes(32).toString('base64url');
    res.cookie('motobas_csrf', csrfToken, { httpOnly: false, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/v1/platform-admin', expires: session.expiresAt });
    res.cookie(PLATFORM_ADMIN_COOKIE, session.token, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict',
      path: '/api/v1/platform-admin', expires: session.expiresAt,
    });
    // Browser clients on another origin cannot read the API-scoped CSRF cookie, so it is also returned. Native apps get a bearer token.
    return { admin: session.admin, expiresAt: session.expiresAt.toISOString(), csrfToken, ...(req.get('x-client-type') === 'mobile' ? { accessToken: session.token } : {}) };
  }

  @UseGuards(PlatformAdminGuard)
  @Delete('logout')
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.service.logout((req.cookies?.[PLATFORM_ADMIN_COOKIE] as string | undefined) ?? /^Bearer (\S+)$/.exec(req.get('authorization') ?? '')?.[1]);
    res.clearCookie('motobas_csrf', { httpOnly: false, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/v1/platform-admin' });
    res.clearCookie(PLATFORM_ADMIN_COOKIE, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict',
      path: '/api/v1/platform-admin',
    });
    return { success: true };
  }

  /** Day report and statistics across all clinics, or one clinic with ?organizationId=. Audited (counts only). */
  @Get('reports/day')
  @UseGuards(PlatformAdminGuard)
  reportDay(@Req() req: PlatformAdminRequest, @Query('date') date: string, @Query('organizationId') organizationId?: string) {
    if (organizationId && !/^[0-9a-f-]{36}$/i.test(organizationId)) throw new BadRequestException('Invalid organization');
    return this.bookings.dayReport({ organizationId }, date, { type: 'ADMIN', id: req.platformAdmin!.id });
  }

  @Get('reports/analytics')
  @UseGuards(PlatformAdminGuard)
  reportAnalytics(@Req() req: PlatformAdminRequest, @Query('days') days?: string, @Query('organizationId') organizationId?: string, @Query('from') from?: string, @Query('to') to?: string) {
    if (organizationId && !/^[0-9a-f-]{36}$/i.test(organizationId)) throw new BadRequestException('Invalid organization');
    return this.bookings.analytics({ organizationId }, days ? Number(days) : undefined, { type: 'ADMIN', id: req.platformAdmin!.id }, { from, to });
  }

  @Get('health')
  @UseGuards(PlatformAdminGuard)
  health(@Req() req: PlatformAdminRequest) { return { authenticated: true, admin: req.platformAdmin, csrfToken: (req.cookies as Record<string, string> | undefined)?.motobas_csrf ?? null }; }

  @Get('overview')
  @UseGuards(PlatformAdminGuard)
  overview(@Query('days') days?: string) { return this.service.overview(days ? Number(days) : 30); }

  @Get('audit-log')
  @UseGuards(PlatformAdminGuard)
  audit(@Query('limit') limit?: string) { return this.service.auditLog(limit ? Number(limit) : 50); }

  @Get('dashboard')
  @UseGuards(PlatformAdminGuard)
  dashboard() { return this.service.dashboard(); }

  @Get('review-queues')
  @UseGuards(PlatformAdminGuard)
  queues() { return this.service.reviewQueues(); }

  @Get('branches')
  @UseGuards(PlatformAdminGuard)
  branches(@Query('filter') filter?: string) { return this.service.branchCatalog(filter === 'inactive' ? 'inactive' : 'all'); }

  @Post('organizations/:organizationId/review')
  @UseGuards(PlatformAdminGuard)
  reviewOrganization(@Req() req: PlatformAdminRequest, @Param('organizationId') id: string, @Body() body: ReviewDto) {
    return this.service.reviewOrganization(req.platformAdmin!.id, id, body.decision, body.reason);
  }

  @Get('payment-destinations')
  @UseGuards(PlatformAdminGuard)
  @Header('Cache-Control', 'no-store')
  paymentDestinations() { return this.service.paymentDestinations(); }

  @Put('organizations/:organizationId/payment-destination')
  @UseGuards(PlatformAdminGuard)
  setPaymentDestination(@Req() req: PlatformAdminRequest, @Param('organizationId', new ParseUUIDPipe()) id: string, @Body() body: PaymentDestinationDto) {
    return this.service.setPaymentDestination(req.platformAdmin!.id, id, body.destination);
  }

  @Get('directory-listings')
  @UseGuards(PlatformAdminGuard)
  directoryListings(@Query('status') status?: string) { return this.service.directoryListings(status); }

  @Post('directory-listings/:id/review')
  @UseGuards(PlatformAdminGuard)
  reviewDirectoryListing(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: ListingReviewDto) {
    return this.service.reviewDirectoryListing(req.platformAdmin!.id, id, body.decision, body.reason);
  }

  @Post('doctors/:doctorId/review')
  @UseGuards(PlatformAdminGuard)
  reviewDoctor(@Req() req: PlatformAdminRequest, @Param('doctorId') id: string, @Body() body: ReviewDto) {
    return this.service.reviewDoctor(req.platformAdmin!.id, id, body.decision, body.reason);
  }

  @Post('organizations/:organizationId/branches/:branchId/activation')
  @UseGuards(PlatformAdminGuard)
  setBranchActive(@Req() req: PlatformAdminRequest, @Param('organizationId') orgId: string,
    @Param('branchId') branchId: string, @Body() body: ActivationDto) {
    return this.service.setBranchActive(req.platformAdmin!.id, orgId, branchId, body.active, body.reason);
  }

  @Post('organizations/:organizationId/branches/:branchId/services/:serviceId/activation')
  @UseGuards(PlatformAdminGuard)
  setServiceActive(@Req() req: PlatformAdminRequest, @Param('organizationId') orgId: string,
    @Param('branchId') branchId: string, @Param('serviceId') serviceId: string,
    @Body() body: ActivationDto) {
    return this.service.setServiceActive(req.platformAdmin!.id, orgId, branchId, serviceId, body.active, body.reason);
  }
}
