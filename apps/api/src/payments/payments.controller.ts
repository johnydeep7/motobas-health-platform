import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  Headers,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SessionAuthGuard, AuthenticatedRequest } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';
import { OrganizationRoles } from '../auth/guards/organization-roles.decorator';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { PaymentAccountDto, PaymentDestinationDto } from './payment-account.dto';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentsService } from './payments.service';

@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly prisma: PrismaService,
  ) {}

  /** Provider webhooks. The signature is verified by the provider adapter. Always 200 for a valid signature so the provider does not retry forever. */
  @Post('webhook/mock')
  @HttpCode(200)
  async mockWebhook(@Body() body: any, @Query() query: Record<string, string>, @Headers() headers: Record<string, string>) {
    const provider = this.payments.mock;
    if (!provider) throw new NotFoundException();
    const ev = provider.parseWebhook(body, query, headers);
    if (!ev) throw new NotFoundException(); // invalid signature looks like an unknown route
    return { result: await this.payments.applyEvent(ev, { provider: 'mock' }) };
  }

  /** Each clinic has its own Paymob account, so the webhook URL carries the clinic id and is verified with that clinic's HMAC secret. */
  @Post('webhook/paymob/:organizationId')
  @HttpCode(200)
  async paymobWebhook(
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() body: any,
    @Query() query: Record<string, string>,
    @Headers() headers: Record<string, string>,
  ) {
    if (this.payments.mode !== 'paymob') throw new NotFoundException();
    const provider = await this.payments.providerFor(organizationId, 'CLINIC');
    if (!provider) throw new NotFoundException();
    const ev = provider.parseWebhook(body, query, headers);
    if (!ev) throw new NotFoundException();
    return { result: await this.payments.applyEvent(ev, { provider: 'paymob', organizationId, destination: 'CLINIC' }) };
  }

  /** The platform owner's own Paymob account. Settles only payments created with destination PLATFORM. */
  @Post('webhook/paymob-platform')
  @HttpCode(200)
  async paymobPlatformWebhook(@Body() body: any, @Query() query: Record<string, string>, @Headers() headers: Record<string, string>) {
    const provider = this.payments.mode === 'paymob' ? this.payments.platformProvider : null;
    if (!provider) throw new NotFoundException();
    const ev = provider.parseWebhook(body, query, headers);
    if (!ev) throw new NotFoundException();
    return { result: await this.payments.applyEvent(ev, { provider: 'paymob', destination: 'PLATFORM' }) };
  }

  /** Administrator only: send this clinic's online payments to the platform owner's account (PLATFORM) or to the clinic's own (CLINIC). */
  @UseGuards(PlatformAdminGuard)
  @Put('admin/organizations/:organizationId/destination')
  adminSetDestination(
    @Req() req: PlatformAdminRequest,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() dto: PaymentDestinationDto,
  ) {
    return this.payments.setDestination(organizationId, dto.destination, { type: 'ADMIN', id: req.platformAdmin!.id });
  }

  /** The clinic owner can always go back to their own account, never to the platform's. */
  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER')
  @Put('organizations/:organizationId/destination')
  ownerSetDestination(
    @Req() req: AuthenticatedRequest,
    @Param('organizationId') organizationId: string,
    @Body() dto: PaymentDestinationDto,
  ) {
    if (dto.destination !== 'CLINIC')
      throw new ForbiddenException({
        code: 'ADMIN_ONLY',
        message: 'Only the platform administrator can send payments to the platform account',
      });
    return this.payments.setDestination(organizationId, 'CLINIC', { type: 'USER', id: req.authUser!.id });
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER')
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/overview')
  overview(@Param('organizationId', new ParseUUIDPipe()) organizationId: string) {
    return this.payments.overview(organizationId);
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER')
  @Header('Cache-Control', 'no-store')
  @Get('organizations/:organizationId/account')
  getAccount(@Param('organizationId') organizationId: string) {
    return this.payments.getAccount(organizationId);
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER')
  @Put('organizations/:organizationId/account')
  setAccount(@Req() req: AuthenticatedRequest, @Param('organizationId') organizationId: string, @Body() dto: PaymentAccountDto) {
    return this.payments.setAccount(organizationId, req.authUser!.id, dto);
  }

  @UseGuards(SessionAuthGuard, OrganizationMembershipGuard)
  @OrganizationRoles('OWNER')
  @Delete('organizations/:organizationId/account')
  deleteAccount(@Req() req: AuthenticatedRequest, @Param('organizationId') organizationId: string) {
    return this.payments.deleteAccount(organizationId, req.authUser!.id);
  }

  /** Sandbox checkout page, mock provider only. */
  @Get('mock/:paymentId')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  async mockPage(@Param('paymentId', new ParseUUIDPipe()) id: string) {
    const p = this.payments.mock;
    if (!p) throw new NotFoundException();
    const pay = await this.prisma.payment.findUnique({ where: { id }, select: { amountCents: true, currency: true, status: true } });
    if (!pay) throw new NotFoundException();
    return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font:18px sans-serif;padding:24px" dir="rtl"><h1>دفع تجريبي</h1><p>المبلغ: ${(pay.amountCents / 100).toFixed(2)} ${pay.currency}</p><p>الحالة: ${pay.status}</p><form method="post" action="/api/v1/payments/mock/${id}/complete"><button name="outcome" value="PAID" style="font-size:20px;padding:12px">ادفع (تجريبي)</button> <button name="outcome" value="FAILED" style="font-size:20px;padding:12px">فشل</button></form>`;
  }

  @Post('mock/:paymentId/complete')
  @HttpCode(200)
  async mockComplete(@Param('paymentId', new ParseUUIDPipe()) id: string, @Body() body: { outcome?: string }) {
    const p = this.payments.mock;
    if (!p) throw new NotFoundException();
    const pay = await this.prisma.payment.findUnique({ where: { id } });
    if (!pay) throw new NotFoundException();
    const outcome = body?.outcome === 'PAID' ? 'PAID' : 'FAILED';
    const ev = p.parseWebhook(
      { paymentId: id, amountCents: pay.amountCents, currency: pay.currency, outcome },
      {},
      { 'x-mock-signature': p.sign(id, pay.amountCents, outcome) },
    );
    return { result: ev ? await this.payments.applyEvent(ev, { provider: 'mock' }) : 'ignored' };
  }
}
