import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { normalizePhone } from '../booking/phone';
import { FeaturesService } from '../growth/features.service';
import { PharmacyOrderDto } from './pharmacy.dto';

/** How many orders one screen returns at once: a day's work at the counter, not a year's archive. */
export const PHARMACY_QUEUE_PAGE_SIZE = 100;

/** The five states and the only moves between them. Delivered is final; cancelled leaves from the first three. */
const MOVES: Record<string, string[]> = {
  REQUESTED: ['PREPARING', 'READY', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
};

/**
 * «طلب صيدلية»: a patient asks a pharmacy for items from its own catalogue, and the pharmacy works the order.
 *
 * A pharmacy is not a clinic: its screen shows orders and the catalogue behind them, and nothing here reads a booking,
 * a visit note or a medical record. The switch `PHARMACY_ORDERS` is the door on both sides, and it is off by default.
 */
@Injectable()
export class PharmacyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
  ) {}

  /** The branch, and the fact that it is a pharmacy's. A clinic's branch id answers «not a pharmacy». */
  private async pharmacyBranch(branchId: string) {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, name: true, organizationId: true, isActive: true, organization: { select: { type: true } } },
    });
    if (!branch) throw new NotFoundException({ code: 'PHARMACY_BRANCH_NOT_FOUND', message: 'Branch not found' });
    if (branch.organization.type !== 'PHARMACY')
      throw new BadRequestException({ code: 'PHARMACY_NOT_A_PHARMACY', message: 'This place is not a pharmacy' });
    return branch;
  }

  /** The items the order names, read from the pharmacy's own visible catalogue so the name and price are what was shown. */
  private async itemsFor(branchId: string, lines: { itemId: string; quantity: number }[]) {
    const unique = [...new Set(lines.map((line) => line.itemId))];
    const rows = await this.prisma.facilityItem.findMany({
      where: { id: { in: unique }, branchId, isVisible: true },
      select: { id: true, nameAr: true, price: true },
    });
    if (rows.length !== unique.length)
      throw new BadRequestException({
        code: 'PHARMACY_ITEM_NOT_FOUND',
        message: 'في حاجة مش موجودة في كتالوج الصيدلية دي. حدّث الصفحة واختار تاني.',
      });
    return lines.map((line, index) => {
      const row = rows.find((r) => r.id === line.itemId)!;
      return { facilityItemId: row.id, nameAr: row.nameAr, price: row.price, quantity: line.quantity, position: index };
    });
  }

  /** The total the pharmacy showed: unknown (null) when any chosen item has no price, never a made-up zero. */
  private totalOf(items: { price: Prisma.Decimal | null; quantity: number }[]) {
    if (items.some((item) => item.price === null)) return null;
    return items.reduce((sum, item) => sum.add(item.price!.mul(item.quantity)), new Prisma.Decimal(0));
  }

  /** A patient sends an order from the pharmacy's page. No account: the pharmacy calls the number it was given. */
  async createFromPatient(dto: PharmacyOrderDto) {
    const branch = await this.pharmacyBranch(dto.branchId);
    if (!(await this.features.featureOpenForClinic(branch.organizationId, 'PHARMACY_ORDERS')))
      throw new NotFoundException({ code: 'FEATURE_CLOSED', message: 'Feature closed' });
    if (!branch.isActive) throw new BadRequestException({ code: 'PHARMACY_BRANCH_CLOSED', message: 'الفرع ده مقفول دلوقتي.' });
    if (!dto.items?.length) throw new BadRequestException({ code: 'PHARMACY_ORDER_EMPTY', message: 'اختار حاجة واحدة على الأقل' });
    const items = await this.itemsFor(branch.id, dto.items);
    const created = await this.prisma.pharmacyOrder.create({
      data: {
        organizationId: branch.organizationId,
        branchId: branch.id,
        patientName: dto.patientName.trim().slice(0, 160),
        patientPhone: normalizePhone(dto.patientPhone),
        note: dto.note?.trim().slice(0, 500) || null,
        totalPrice: this.totalOf(items),
        items: { create: items },
      },
      select: { id: true },
    });
    return { reference: created.id.slice(0, 8).toUpperCase(), status: 'REQUESTED', branchName: branch.name };
  }

  /**
   * The pharmacy's own queue. The caller's membership decides which pharmacy: there is no organization id in the
   * address, so a member of one pharmacy cannot read another's orders by changing a number.
   */
  private async myPharmacy(userId: string) {
    const membership = await this.prisma.organizationMembership.findFirst({
      where: { userId, organization: { type: 'PHARMACY' } },
      select: { organizationId: true, branchId: true, role: true, organization: { select: { name: true } } },
    });
    if (!membership) throw new ForbiddenException({ code: 'PHARMACY_NOT_YOURS', message: 'This is not your pharmacy' });
    return membership;
  }

  async list(userId: string, status?: string) {
    const membership = await this.myPharmacy(userId);
    if (!(await this.features.featureOpenForClinic(membership.organizationId, 'PHARMACY_ORDERS')))
      throw new NotFoundException({ code: 'FEATURE_CLOSED', message: 'Feature closed' });
    const rows = await this.prisma.pharmacyOrder.findMany({
      where: {
        organizationId: membership.organizationId,
        ...(membership.branchId ? { branchId: membership.branchId } : {}),
        ...(status && Object.keys(MOVES).includes(status) ? { status: status as never } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: PHARMACY_QUEUE_PAGE_SIZE,
      select: {
        id: true,
        patientName: true,
        patientPhone: true,
        note: true,
        status: true,
        totalPrice: true,
        currency: true,
        createdAt: true,
        items: { orderBy: { position: 'asc' }, select: { id: true, nameAr: true, price: true, quantity: true } },
      },
    });
    return { pharmacyName: membership.organization.name, orders: rows };
  }

  /** One move: the pharmacy says what it did with the order, and only the moves the state machine allows. */
  async move(userId: string, orderId: string, status: string, reason?: string) {
    const membership = await this.myPharmacy(userId);
    if (!(await this.features.featureOpenForClinic(membership.organizationId, 'PHARMACY_ORDERS')))
      throw new NotFoundException({ code: 'FEATURE_CLOSED', message: 'Feature closed' });
    const order = await this.prisma.pharmacyOrder.findFirst({
      where: { id: orderId, organizationId: membership.organizationId },
      select: { id: true, status: true },
    });
    if (!order) throw new NotFoundException({ code: 'PHARMACY_ORDER_NOT_FOUND', message: 'Order not found' });
    if (!MOVES[order.status]?.includes(status))
      throw new ConflictException({ code: 'PHARMACY_ORDER_MOVE_REFUSED', message: 'مش ممكن الطلب ينتقل للحالة دي من هنا.' });
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.pharmacyOrder.update({
        where: { id: order.id },
        data: {
          status: status as never,
          ...(status === 'PREPARING' ? { preparedAt: now } : {}),
          ...(status === 'READY' ? { readyAt: now } : {}),
          ...(status === 'DELIVERED' ? { deliveredAt: now } : {}),
          ...(status === 'CANCELLED' ? { cancelledAt: now, cancelReason: reason?.trim().slice(0, 300) || null } : {}),
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorType: AuditActorType.USER,
          actorUserId: userId,
          action: 'PHARMACY_ORDER_MOVED',
          entityType: 'PharmacyOrder',
          entityId: order.id,
          metadata: { from: order.status, to: status, reason: reason ?? null },
        },
      }),
    ]);
    return { id: order.id, status };
  }
}
