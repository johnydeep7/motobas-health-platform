import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { canMoveLabOrder, labOrderReference, type LabOrderStatus } from '@motobas/contracts';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { normalizePhone } from '../booking/phone';
import { DeskLabRequestDto, LabRequestDto } from './labs.dto';

export { LAB_MANAGE_ROLES, LAB_WORK_ROLES, canWorkLabOrders, roleAllowedForType, refuseForeignLabRole } from '../common/membership-roles';

type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];
/** Who moved a request: the lab's own signed-in user, or the platform admin. Both land in the same log. */
type LabActor = { kind: 'USER'; userId: string } | { kind: 'ADMIN'; adminId: string };

/** How many requests one screen returns at once. The queues are worked from the top, so this is a day's work, not a year's. */
export const LAB_QUEUE_PAGE_SIZE = 100;

/** The same phone sending the same tests twice inside this window is one request, not two taps. */
export const LAB_DUPLICATE_WINDOW_MS = 10 * 60_000;

/**
 * A laboratory's work: a request for a test arrives, the lab takes it into work, the result is ready, the patient has it.
 *
 * Two doors lead in and both land in the same queue: the patient sends a request from the lab's own page, or the lab's
 * desk takes one for someone standing in front of it. `source` is the only difference, and it is recorded because a
 * report that cannot tell a request the site brought from one the desk typed is not a report.
 *
 * What this service never does: read a patient's medical record, a visit note, or anything a clinic's screens own. A
 * lab's work is a test and a result, and the result is handed over in person or on the phone — the platform has no
 * patient message channel, so the screen says so instead of pretending to send one.
 */
@Injectable()
export class LabsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The branch, and the fact that it is a laboratory's. Every lab endpoint passes through here, so a clinic's branch id
   * typed into a lab address answers «this is not a lab» instead of opening a queue nothing will ever fill.
   */
  private async labBranch(branchId: string, organizationId?: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, ...(organizationId ? { organizationId } : {}) },
      select: { id: true, name: true, organizationId: true, isActive: true, organization: { select: { type: true, name: true } } },
    });
    if (!branch) throw new NotFoundException({ code: 'LAB_BRANCH_NOT_FOUND', message: 'Branch not found' });
    if (branch.organization.type !== 'LABORATORY')
      throw new BadRequestException({
        code: 'LAB_NOT_A_LABORATORY',
        message: 'This place is not a laboratory, so it has no test requests',
      });
    return branch;
  }

  /**
   * The tests the request names, read from the lab's own catalogue so the name and the price on the request are the
   * ones the patient saw. An id from another branch, a hidden test, or an id that does not exist refuses the whole
   * request: a request for a test the lab does not offer is a request nobody can answer.
   */
  private async testsFor(branchId: string, itemIds: string[]) {
    const unique = [...new Set(itemIds)];
    const rows = await this.prisma.facilityItem.findMany({
      where: { id: { in: unique }, branchId, isVisible: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, nameAr: true, price: true, currency: true, sampleType: true, turnaroundHours: true },
    });
    if (rows.length !== unique.length)
      throw new BadRequestException({
        code: 'LAB_TEST_NOT_FOUND',
        message: 'في تحليل مش موجود في المعمل ده. حدّث الصفحة واختار تاني.',
      });
    // The order the patient picked them in is the order the lab reads them in.
    return unique.map((id) => rows.find((row) => row.id === id)!).filter(Boolean);
  }

  /**
   * The request's own total: the sum of what the lab charges today. A test with no price on record makes the total
   * unknown rather than zero, so the page says «السعر عند المعمل» instead of telling a patient his tests are free.
   */
  private totalOf(tests: { price: Prisma.Decimal | null }[]): { totalPrice: Prisma.Decimal | null } {
    if (tests.some((t) => t.price === null)) return { totalPrice: null };
    const sum = tests.reduce((acc, t) => acc.add(t.price ?? new Prisma.Decimal(0)), new Prisma.Decimal(0));
    return { totalPrice: sum };
  }

  private reference(id: string): string {
    return labOrderReference(id);
  }

  /**
   * A patient sends a request from the lab's page. No account, no session, no code: the lab calls the number it was
   * given, which is how every laboratory in the directory already works. Nothing about the sender is stored — no
   * address, no device — because the request needs a name, a number and the tests, and nothing else.
   */
  async createFromPatient(dto: LabRequestDto) {
    const branch = await this.labBranch(dto.branchId);
    if (!branch.isActive) throw new BadRequestException({ code: 'LAB_BRANCH_CLOSED', message: 'الفرع ده مقفول دلوقتي.' });
    const patientPhone = normalizePhone(dto.patientPhone);
    const tests = await this.testsFor(branch.id, dto.itemIds);
    const duplicate = await this.recentDuplicate(
      branch.id,
      patientPhone,
      tests.map((t) => t.id),
    );
    if (duplicate) return { reference: this.reference(duplicate), status: 'REQUESTED', branchName: branch.name, duplicate: true };
    const created = await this.create(branch.organizationId, branch.id, {
      patientName: dto.patientName,
      patientPhone,
      note: dto.note,
      tests,
      source: 'PATIENT',
    });
    return { reference: this.reference(created.id), status: 'REQUESTED', branchName: branch.name, duplicate: false };
  }

  /** The lab's desk takes a request for someone standing there. The branch is the desk's own. */
  async createFromDesk(userId: string, organizationId: string, branchId: string, dto: DeskLabRequestDto) {
    const branch = await this.labBranch(branchId, organizationId);
    const patientPhone = normalizePhone(dto.patientPhone);
    const tests = await this.testsFor(branch.id, dto.itemIds);
    const created = await this.create(organizationId, branch.id, {
      patientName: dto.patientName,
      patientPhone,
      note: dto.note,
      tests,
      source: 'DESK',
      actorUserId: userId,
    });
    return { id: created.id, reference: this.reference(created.id), status: 'REQUESTED' };
  }

  /**
   * The same patient sending the same tests twice in ten minutes is one request. Without this, a slow page or a double
   * tap puts the patient in the queue twice and the lab draws his blood twice.
   */
  private async recentDuplicate(branchId: string, patientPhone: string, itemIds: string[]) {
    const since = new Date(Date.now() - LAB_DUPLICATE_WINDOW_MS);
    const rows = await this.prisma.labOrder.findMany({
      where: { branchId, patientPhone, status: 'REQUESTED', createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, items: { select: { facilityItemId: true } } },
    });
    // Plain code-unit order on both sides of the comparison: a locale-aware sort would order the same two ids
    // differently depending on the machine's locale, and the two lists would stop matching.
    const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
    const wanted = [...itemIds].sort(byCodeUnit).join(',');
    return (
      rows.find(
        (row) =>
          row.items
            .map((i) => i.facilityItemId ?? '')
            .sort(byCodeUnit)
            .join(',') === wanted,
      )?.id ?? null
    );
  }

  private async create(
    organizationId: string,
    branchId: string,
    input: {
      patientName: string;
      patientPhone: string;
      note?: string;
      tests: {
        id: string;
        nameAr: string;
        price: Prisma.Decimal | null;
        currency: string;
        sampleType: string | null;
        turnaroundHours: number | null;
      }[];
      source: 'PATIENT' | 'DESK';
      actorUserId?: string;
    },
  ) {
    const { totalPrice } = this.totalOf(input.tests);
    const currency = input.tests.find((t) => t.currency)?.currency ?? 'EGP';
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.labOrder.create({
        data: {
          organizationId,
          branchId,
          patientName: input.patientName.trim().replace(/\s+/g, ' ').slice(0, 160),
          patientPhone: input.patientPhone,
          note: input.note?.trim().replace(/\s+/g, ' ').slice(0, 500) || null,
          status: 'REQUESTED',
          source: input.source,
          totalPrice,
          currency,
          items: {
            create: input.tests.map((test, index) => ({
              facilityItemId: test.id,
              nameAr: test.nameAr,
              price: test.price,
              sampleType: test.sampleType,
              turnaroundHours: test.turnaroundHours,
              position: index,
            })),
          },
        },
        select: { id: true, createdAt: true },
      });
      if (input.actorUserId)
        await this.audit(tx, { kind: 'USER', userId: input.actorUserId }, 'LAB_ORDER_CREATED', order.id, undefined, {
          branchId,
          source: input.source,
        });
      return order;
    });
  }

  /**
   * The three queues and the count of each. The count comes back with the list so a tab shows its number without a
   * second call, and the tab's number is the same query the list runs — never a number the screen keeps itself.
   */
  async list(organizationId: string, branchId: string, status?: string) {
    await this.labBranch(branchId, organizationId);
    const wanted: LabOrderStatus[] = ['REQUESTED', 'IN_PROGRESS', 'READY', 'DELIVERED', 'CANCELLED'].includes(status ?? '')
      ? [status as LabOrderStatus]
      : ['REQUESTED', 'IN_PROGRESS', 'READY'];
    const [orders, counts] = await Promise.all([
      this.prisma.labOrder.findMany({
        where: { organizationId, branchId, status: { in: wanted } },
        // A new request is read newest first, so the one that just arrived is at the top of its queue. Work already
        // taken in is read oldest first: the sample drawn first is the result the patient is waiting for longest.
        orderBy: wanted.length === 1 && wanted[0] === 'REQUESTED' ? { createdAt: 'desc' } : { createdAt: 'asc' },
        take: LAB_QUEUE_PAGE_SIZE,
        select: {
          id: true,
          patientName: true,
          patientPhone: true,
          note: true,
          status: true,
          source: true,
          totalPrice: true,
          currency: true,
          createdAt: true,
          acceptedAt: true,
          readyAt: true,
          deliveredAt: true,
          items: {
            orderBy: { position: 'asc' },
            select: { id: true, nameAr: true, price: true, sampleType: true, turnaroundHours: true },
          },
        },
      }),
      this.counts(organizationId, branchId),
    ]);
    return {
      orders: orders.map((o) => ({
        ...o,
        reference: this.reference(o.id),
        totalPrice: o.totalPrice === null ? null : Number(o.totalPrice),
        items: o.items.map((i) => ({ ...i, price: i.price === null ? null : Number(i.price) })),
      })),
      counts,
    };
  }

  private async counts(organizationId: string, branchId: string) {
    const rows = await this.prisma.labOrder.groupBy({
      by: ['status'],
      where: { organizationId, branchId, status: { in: ['REQUESTED', 'IN_PROGRESS', 'READY'] } },
      _count: { _all: true },
    });
    const counts: Record<string, number> = { REQUESTED: 0, IN_PROGRESS: 0, READY: 0 };
    for (const row of rows) counts[row.status] = row._count._all;
    return counts;
  }

  /** The one move on a request, refused unless the state machine in the contracts package allows it. */
  async move(userId: string, organizationId: string, branchId: string, orderId: string, status: string, reason?: string) {
    await this.labBranch(branchId, organizationId);
    return this.applyMove({ kind: 'USER', userId }, branchId, status, reason, orderId, organizationId);
  }

  /**
   * The same move, made by the platform admin when a lab calls about a request it cannot find.
   *
   * The rules are the ones the lab's own screen uses: the contracts package's state machine, and no step backwards,
   * because an admin who could walk a delivered result back to «طلب جديد» would make the patient's page lie. What is
   * different is the row it leaves: the log says an administrator moved it, and which one.
   */
  async moveForAdmin(adminId: string, branchId: string, orderId: string, status: string, reason?: string) {
    await this.labBranch(branchId);
    return this.applyMove({ kind: 'ADMIN', adminId }, branchId, status, reason, orderId);
  }

  /** One move, whichever side asked for it: the same refusal, the same audit row, a different actor on it. */
  private async applyMove(
    actor: LabActor,
    branchId: string,
    status: string,
    reason: string | undefined,
    orderId: string,
    organizationId?: string,
  ) {
    const order = await this.prisma.labOrder.findFirst({
      where: { id: orderId, branchId, ...(organizationId ? { organizationId } : {}) },
      select: { id: true, status: true },
    });
    if (!order) throw new NotFoundException({ code: 'LAB_ORDER_NOT_FOUND', message: 'Request not found' });
    if (!canMoveLabOrder(order.status, status))
      throw new ConflictException({
        code: 'LAB_ORDER_INVALID_MOVE',
        message: 'الطلب ده مش في حالة تسمح بالخطوة دي. حدّث الشاشة وشوف آخر حالة.',
        from: order.status,
        to: status,
      });
    const now = new Date();
    const data: Prisma.LabOrderUpdateInput = { status: status as LabOrderStatus };
    if (status === 'IN_PROGRESS') data.acceptedAt = now;
    if (status === 'READY') data.readyAt = now;
    if (status === 'DELIVERED') data.deliveredAt = now;
    if (status === 'CANCELLED') {
      data.cancelledAt = now;
      data.cancelReason = reason?.trim().slice(0, 300) || null;
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.labOrder.update({ where: { id: orderId }, data });
      await this.audit(tx, actor, `LAB_ORDER_${status}`, orderId, reason, { branchId, from: order.status, to: status });
    });
    return { id: orderId, status };
  }

  /**
   * What the desk's «طلب جديد» form offers: the lab's visible tests, with what a request needs to show — the price,
   * the sample and how long the result takes.
   */
  async catalog(organizationId: string, branchId: string) {
    await this.labBranch(branchId, organizationId);
    const rows = await this.prisma.facilityItem.findMany({
      where: { branchId, isVisible: true },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, nameAr: true, price: true, currency: true, sampleType: true, turnaroundHours: true, isAvailable: true },
    });
    return rows.map((r) => ({ ...r, price: r.price === null ? null : Number(r.price) }));
  }

  /** The platform admin's read of a lab's queues, for when a lab calls and cannot find a request. */
  async listForAdmin(branchId: string) {
    const branch = await this.labBranch(branchId);
    return this.list(branch.organizationId, branchId);
  }

  private audit(tx: Tx, actor: LabActor, action: string, entityId: string, reason?: string, metadata?: Record<string, unknown>) {
    return tx.auditLog.create({
      data: {
        ...(actor.kind === 'USER' ? { actorUserId: actor.userId, actorType: AuditActorType.USER } : { actorType: AuditActorType.ADMIN }),
        action,
        entityType: 'LabOrder',
        entityId,
        reason: reason?.slice(0, 500) ?? null,
        metadata: { ...(actor.kind === 'ADMIN' ? { platformAdminId: actor.adminId } : {}), ...(metadata ?? {}) } as Prisma.InputJsonValue,
      },
    });
  }
}
