import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  PaymentEvent,
  PaymentProvider,
  MockPaymentProvider,
  mockProviderFromEnv,
  paymentMode,
  paymobForClinic,
  paymobForPlatform,
} from './payment.provider';
import { credentialsKeyConfigured, decryptSecret, encryptSecret } from './credentials.crypto';
import { priceIsPayable } from '../common/patient-price';

export const paymentHoldMinutes = () => Number(process.env.PAYMENT_HOLD_MINUTES) || 30;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  readonly mock: MockPaymentProvider | null = mockProviderFromEnv();
  readonly mode = paymentMode();
  readonly platformProvider: PaymentProvider | null = paymobForPlatform();
  constructor(private readonly prisma: PrismaService) {
    if (this.mode === 'paymob' && !credentialsKeyConfigured())
      throw new Error('PAYMENT_CREDENTIALS_KEY (32 bytes, base64) is required when PAYMENT_PROVIDER=paymob');
  }

  /** Where this clinic's money goes: CLINIC (its own Paymob account) or PLATFORM (the platform owner's account). Only an administrator can choose PLATFORM. */
  platformDestinationAvailable() {
    return this.mock || !!this.platformProvider;
  }

  async destinationOf(organizationId: string): Promise<'CLINIC' | 'PLATFORM'> {
    const o = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { paymentDestination: true } });
    return o?.paymentDestination === 'PLATFORM' ? 'PLATFORM' : 'CLINIC';
  }

  /** The provider for one clinic, following its destination. Mock: shared sandbox. */
  async providerFor(organizationId: string, destination?: 'CLINIC' | 'PLATFORM'): Promise<PaymentProvider | null> {
    if (this.mock) return this.mock;
    if (this.mode !== 'paymob') return null;
    const dest = destination ?? (await this.destinationOf(organizationId));
    if (dest === 'PLATFORM') return this.platformProvider;
    const a = await this.prisma.paymentAccount.findUnique({ where: { organizationId } });
    if (!a) return null;
    return paymobForClinic({
      organizationId,
      publicKey: a.publicKey,
      secretKey: decryptSecret(a.secretKeyEnc),
      hmacSecret: decryptSecret(a.hmacSecretEnc),
      integrationIds: a.integrationIds as Array<number | string>,
    });
  }

  /** Which of these clinics can take online payment right now. */
  async organizationsWithOnline(ids: string[]): Promise<Set<string>> {
    if (this.mock) return new Set(ids);
    if (this.mode !== 'paymob' || !ids.length) return new Set();
    const rows = await this.prisma.organization.findMany({
      where: { id: { in: ids } },
      select: { id: true, paymentDestination: true, paymentAccount: { select: { id: true } } },
    });
    return new Set(
      rows.filter((r) => (r.paymentDestination === 'PLATFORM' ? !!this.platformProvider : !!r.paymentAccount)).map((r) => r.id),
    );
  }

  /** Administrator only (route guard). PLATFORM needs the platform account to be configured on the server. */
  async setDestination(organizationId: string, destination: 'CLINIC' | 'PLATFORM', actor: { type: 'ADMIN' | 'USER'; id: string }) {
    if (destination === 'PLATFORM' && !this.mock && !this.platformProvider)
      throw new BadRequestException({
        code: 'PLATFORM_ACCOUNT_NOT_CONFIGURED',
        message: 'The platform Paymob account is not configured on this server',
      });
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true } });
    if (!org) throw new NotFoundException();
    await this.prisma.$transaction([
      this.prisma.organization.update({ where: { id: organizationId }, data: { paymentDestination: destination } }),
      // Switching never moves an existing payment. New online bookings use the new destination; the clinic must opt services in again.
      this.prisma.branchService.updateMany({ where: { branch: { organizationId } }, data: { acceptsOnlinePayment: false } }),
      this.prisma.auditLog.create({
        data: {
          action: 'PAYMENT_DESTINATION_SET',
          entityType: 'ORGANIZATION',
          entityId: organizationId,
          actorType: 'USER',
          actorUserId: actor.type === 'USER' ? actor.id : null,
          metadata: { destination, by: actor.type === 'ADMIN' ? `platform-admin:${actor.id}` : 'owner' },
        },
      }),
    ]);
    return this.getAccount(organizationId);
  }

  /** Online payment needs: the clinic's provider account, the clinic's opt-in for this service and a verified price. */
  canPayOnline(
    s: { acceptsOnlinePayment: boolean; price: Prisma.Decimal | number | string | null; priceVerifiedAt: Date | null },
    clinicHasProvider: boolean,
  ) {
    return clinicHasProvider && s.acceptsOnlinePayment && priceIsPayable(s);
  }

  // ---- clinic payment account (owner only). Secrets are encrypted at rest and never returned. ----
  async getAccount(organizationId: string) {
    const a = await this.prisma.paymentAccount.findUnique({
      where: { organizationId },
      select: { provider: true, publicKey: true, integrationIds: true, updatedAt: true },
    });
    const destination = await this.destinationOf(organizationId);
    return {
      providerMode: this.mode,
      destination,
      platformAccountAvailable: !!this.platformProvider,
      configured: destination === 'PLATFORM' ? !!this.platformProvider : !!a,
      account: a
        ? { provider: a.provider, publicKeyHint: `…${a.publicKey.slice(-4)}`, integrationIds: a.integrationIds, updatedAt: a.updatedAt }
        : null,
    };
  }
  /** Owner screen data: account state, destination and every service of the clinic with its online-payment switch. */
  async overview(organizationId: string) {
    const [account, services] = await Promise.all([
      this.getAccount(organizationId),
      this.prisma.branchService.findMany({
        where: { branch: { organizationId } },
        orderBy: [{ branchId: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          branchId: true,
          price: true,
          priceVerifiedAt: true,
          acceptsOnlinePayment: true,
          branch: { select: { name: true } },
          medicalService: { select: { nameAr: true } },
        },
      }),
    ]);
    return {
      ...account,
      canTakeOnline: account.configured,
      services: services.map((x) => ({
        id: x.id,
        branchId: x.branchId,
        branch: x.branch.name,
        name: x.medicalService.nameAr,
        price: x.price,
        priceVerified: !!x.priceVerifiedAt,
        acceptsOnlinePayment: x.acceptsOnlinePayment,
      })),
    };
  }
  async setAccount(
    organizationId: string,
    actorUserId: string,
    dto: { publicKey: string; secretKey: string; hmacSecret: string; integrationIds: Array<number | string> },
  ) {
    if (this.mode !== 'paymob')
      throw new BadRequestException({ code: 'PAYMENT_MODE_OFF', message: 'Paymob is not enabled on this server' });
    const data = {
      provider: 'paymob',
      publicKey: dto.publicKey,
      secretKeyEnc: encryptSecret(dto.secretKey),
      hmacSecretEnc: encryptSecret(dto.hmacSecret),
      integrationIds: dto.integrationIds as Prisma.InputJsonValue,
    };
    await this.prisma.$transaction([
      this.prisma.paymentAccount.upsert({ where: { organizationId }, create: { organizationId, ...data }, update: data }),
      this.prisma.auditLog.create({
        data: {
          action: 'PAYMENT_ACCOUNT_SET',
          entityType: 'ORGANIZATION',
          entityId: organizationId,
          actorType: 'USER',
          actorUserId,
          metadata: { provider: 'paymob' },
        },
      }),
    ]);
    return this.getAccount(organizationId);
  }
  async deleteAccount(organizationId: string, actorUserId: string) {
    await this.prisma.$transaction([
      this.prisma.paymentAccount.deleteMany({ where: { organizationId } }),
      this.prisma.branchService.updateMany({ where: { branch: { organizationId } }, data: { acceptsOnlinePayment: false } }),
      this.prisma.auditLog.create({
        data: { action: 'PAYMENT_ACCOUNT_REMOVED', entityType: 'ORGANIZATION', entityId: organizationId, actorType: 'USER', actorUserId },
      }),
    ]);
    return this.getAccount(organizationId);
  }

  /** Called after the booking exists. Creates the payment row and the provider checkout. Returns the one-time checkout URL. */
  async startOnlinePayment(
    bookingId: string,
  ): Promise<{ paymentId: string; checkoutUrl: string; amountCents: number; currency: string; expiresAt: string }> {
    const b = await this.prisma.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: {
        branchId: true,
        patientNameSnapshot: true,
        patientPhoneSnapshot: true,
        branchService: { select: { price: true, currency: true, medicalService: { select: { nameAr: true } } } },
      },
    });
    const org = await this.prisma.branch.findUniqueOrThrow({ where: { id: b.branchId }, select: { organizationId: true } });
    const destination = await this.destinationOf(org.organizationId);
    const provider = await this.providerFor(org.organizationId, destination);
    if (!provider)
      throw new ServiceUnavailableException({ code: 'ONLINE_PAYMENT_UNAVAILABLE', message: 'Online payment is not available' });
    const price = b.branchService.price;
    if (price === null) throw new BadRequestException({ code: 'PAYMENT_NO_PRICE', message: 'No price' });
    const amountCents = Math.round(Number(price) * 100);
    const expiresAt = new Date(Date.now() + paymentHoldMinutes() * 60_000);
    const pay = await this.prisma.payment.create({
      data: { bookingId, destination, provider: provider.name, amountCents, currency: b.branchService.currency, expiresAt },
    });
    try {
      const out = await provider.createCheckout({
        paymentId: pay.id,
        amountCents,
        currency: pay.currency,
        description: b.branchService.medicalService.nameAr,
        patientName: b.patientNameSnapshot,
        patientPhone: b.patientPhoneSnapshot,
      });
      await this.prisma.payment.update({ where: { id: pay.id }, data: { providerRef: out.providerRef || null } });
      return { paymentId: pay.id, checkoutUrl: out.checkoutUrl, amountCents, currency: pay.currency, expiresAt: expiresAt.toISOString() };
    } catch (e) {
      await this.prisma.payment.update({ where: { id: pay.id }, data: { status: 'FAILED' } });
      this.logger.error(`checkout creation failed for booking ${bookingId}: ${(e as Error).message}`);
      throw new BadGatewayException({
        code: 'PAYMENT_PROVIDER_ERROR',
        message: 'Could not start the payment. Choose cash at the clinic or try again.',
      });
    }
  }

  /** Applies a verified provider event. Idempotent: replays change nothing. Amount and currency must match what we asked for. */
  async applyEvent(
    ev: PaymentEvent,
    scope: { provider: string; organizationId?: string; destination?: 'CLINIC' | 'PLATFORM' },
  ): Promise<'applied' | 'ignored' | 'mismatch'> {
    if (ev.outcome === 'PENDING') return 'ignored';
    return this.prisma.$transaction(async (tx) => {
      const pay = await tx.payment.findUnique({
        where: { id: ev.paymentId },
        include: { booking: { select: { id: true, status: true, branchId: true } } },
      });
      // A webhook verified with clinic A's secret must never settle clinic B's payment.
      if (
        !pay ||
        pay.provider !== scope.provider ||
        (scope.destination && pay.destination !== scope.destination) ||
        (scope.organizationId &&
          (await tx.branch.findUnique({ where: { id: pay.booking.branchId }, select: { organizationId: true } }))?.organizationId !==
            scope.organizationId)
      )
        return 'ignored';
      if (pay.status === 'PAID' || pay.status === 'REFUND_DUE' || pay.status === 'REFUNDED') return 'ignored';
      if (ev.outcome === 'FAILED') {
        await tx.payment.update({ where: { id: pay.id }, data: { status: 'FAILED' } });
        return 'applied';
      }
      if (ev.amountCents !== pay.amountCents || ev.currency !== pay.currency) {
        this.logger.error(`payment ${pay.id}: amount/currency mismatch, not marked paid`);
        return 'mismatch';
      }
      const bookingDead = ['CANCELLED', 'EXPIRED', 'REJECTED'].includes(pay.booking.status);
      await tx.payment.update({
        where: { id: pay.id },
        data: { status: bookingDead ? 'REFUND_DUE' : 'PAID', paidAt: new Date(), providerRef: pay.providerRef ?? ev.providerRef ?? null },
      });
      await tx.auditLog.create({
        data: {
          action: bookingDead ? 'PAYMENT_REFUND_DUE' : 'PAYMENT_PAID',
          entityType: 'BOOKING',
          entityId: pay.bookingId,
          actorType: 'SYSTEM',
          metadata: { paymentId: pay.id, provider: pay.provider },
        },
      });
      return 'applied';
    });
  }

  /** After a booking is cancelled: a paid payment becomes REFUND_DUE (the clinic refunds in the provider dashboard); an unpaid one is closed. */
  async onBookingCancelled(tx: Prisma.TransactionClient, bookingId: string) {
    await tx.payment.updateMany({ where: { bookingId, status: 'PAID' }, data: { status: 'REFUND_DUE' } });
    await tx.payment.updateMany({ where: { bookingId, status: 'PENDING' }, data: { status: 'EXPIRED' } });
  }

  async summaryFor(bookingId: string) {
    const p = await this.prisma.payment.findFirst({
      where: { bookingId },
      orderBy: { createdAt: 'desc' },
      select: { status: true, amountCents: true, currency: true, expiresAt: true },
    });
    return p ?? null;
  }
}
