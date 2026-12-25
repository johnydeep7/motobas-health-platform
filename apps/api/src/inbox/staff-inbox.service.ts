import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const CAIRO = 'Africa/Cairo';
const when = (value: Date | string | null | undefined) =>
  value ? new Intl.DateTimeFormat('ar-EG', { timeZone: CAIRO, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '';

/** The outbox row this notification came from. Only the fields the inbox needs. */
export interface OutboxEvent {
  id: string;
  eventKey: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
}

/** Outbox event types that a clinic should see in its bell. Anything else (an OTP, a digest) is not a staff event. */
const TYPE_BY_EVENT: Record<string, 'BOOKING_CREATED' | 'BOOKING_CANCELLED' | 'BOOKING_RESCHEDULED' | 'BOOKING_REMINDER'> = {
  BOOKING_CREATED: 'BOOKING_CREATED',
  BOOKING_CANCELLED: 'BOOKING_CANCELLED',
  BOOKING_RESCHEDULED: 'BOOKING_RESCHEDULED',
  BOOKING_REMINDER: 'BOOKING_REMINDER',
};

export type StaffNotificationView = {
  id: string;
  type: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  bookingId: string | null;
  publicReference: string | null;
  organizationId: string;
  branchId: string | null;
  data: Record<string, unknown>;
};

type Membership = { organizationId: string; branchId: string | null; role: string; joinedAt?: string };

/**
 * The clinic-facing notification inbox.
 *
 * It is fed by the notification outbox and never by a second event source: when the dispatcher picks up an outbox
 * row it also records the staff copy here, so a booking made while nobody is looking at the panel still shows up in
 * the bell, and replaying the outbox cannot duplicate an item (event_key is unique).
 *
 * Visibility follows membership: a member tied to one branch sees that branch's items, a clinic-wide member
 * (branch_id null) sees every branch of the clinic.
 */
@Injectable()
export class StaffInboxService {
  constructor(private readonly prisma: PrismaService) {}

  /** Record the staff copy of one outbox event. Returns true when a new item was written. */
  async recordFromOutbox(item: OutboxEvent): Promise<boolean> {
    if (item.aggregateType !== 'BOOKING') return false;
    const type = TYPE_BY_EVENT[item.eventType];
    if (!type) return false;
    const facts = await this.bookingFacts(item.aggregateId);
    if (!facts) return false;
    const previousStartAt = type === 'BOOKING_RESCHEDULED' ? await this.previousStartAt(item.aggregateId) : null;
    const data = {
      ...facts,
      eventType: item.eventType,
      previousStartAt: previousStartAt ? previousStartAt.toISOString() : null,
    };
    return this.insert(item.eventKey, type, facts, data);
  }

  /**
   * Record that a message for this booking could not be delivered, so the clinic knows the patient was never told
   * and someone has to call. Written once per outbox event, on the first failed attempt rather than after six.
   */
  async recordUndelivered(item: OutboxEvent, reason: string): Promise<boolean> {
    if (item.aggregateType !== 'BOOKING') return false;
    const facts = await this.bookingFacts(item.aggregateId);
    if (!facts) return false;
    return this.insert(`undelivered:${item.eventKey}`, 'MESSAGE_UNDELIVERED', facts, {
      ...facts,
      eventType: item.eventType,
      failure: reason.slice(0, 80),
    });
  }

  private async insert(
    eventKey: string,
    type: 'BOOKING_CREATED' | 'BOOKING_CANCELLED' | 'BOOKING_RESCHEDULED' | 'BOOKING_REMINDER' | 'MESSAGE_UNDELIVERED',
    facts: { organizationId: string; branchId: string; bookingId: string },
    data: Record<string, unknown>,
  ) {
    const written = await this.prisma.staffNotification.createMany({
      data: [
        {
          eventKey: eventKey.slice(0, 180),
          type,
          organizationId: facts.organizationId,
          branchId: facts.branchId,
          bookingId: facts.bookingId,
          data: data as Prisma.InputJsonValue,
        },
      ],
      skipDuplicates: true,
    });
    return written.count === 1;
  }

  /** Everything a rendered item needs, in one read. Null when the booking is gone. */
  private async bookingFacts(bookingId: string) {
    const b = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        publicReference: true,
        patientNameSnapshot: true,
        status: true,
        mode: true,
        preferredStartAt: true,
        confirmedStartAt: true,
        cancellationReason: true,
        branchId: true,
        branchService: {
          select: {
            price: true,
            currency: true,
            medicalService: { select: { nameAr: true } },
            doctor: { select: { fullName: true } },
            branch: { select: { name: true, organizationId: true, organization: { select: { name: true } } } },
          },
        },
      },
    });
    if (!b) return null;
    return {
      bookingId: b.id,
      organizationId: b.branchService.branch.organizationId,
      branchId: b.branchId,
      publicReference: b.publicReference,
      patientName: b.patientNameSnapshot,
      status: b.status,
      mode: b.mode,
      serviceName: b.branchService.medicalService.nameAr,
      doctorName: b.branchService.doctor?.fullName ?? null,
      price: b.branchService.price === null ? null : Number(b.branchService.price),
      currency: b.branchService.currency,
      when: (b.confirmedStartAt ?? b.preferredStartAt)?.toISOString() ?? null,
      reason: b.cancellationReason,
      clinicName: b.branchService.branch.organization.name,
      branchName: b.branchService.branch.name,
    };
  }

  private async previousStartAt(bookingId: string): Promise<Date | null> {
    const event = await this.prisma.bookingEvent.findFirst({
      where: { bookingId, eventType: 'BOOKING_RESCHEDULED' },
      orderBy: { createdAt: 'desc' },
      select: { metadata: true },
    });
    const value = (event?.metadata as { previousStartAt?: string } | null)?.previousStartAt;
    return value ? new Date(value) : null;
  }

  /** The title and body the panel and the app show. Built here so every client shows the same Arabic words. */
  private render(item: { type: string; createdAt: Date; data: Prisma.JsonValue }): { title: string; body: string } {
    const d = (item.data ?? {}) as Record<string, unknown>;
    const patient = String(d.patientName ?? 'مريض');
    const service = String(d.serviceName ?? '');
    const ref = String(d.publicReference ?? '');
    const at = when(d.when as string | null);
    const previous = when(d.previousStartAt as string | null);
    const where = [service, at].filter(Boolean).join(' · ');
    switch (item.type) {
      case 'BOOKING_CREATED':
        return d.mode === 'REQUEST'
          ? { title: 'طلب حجز جديد', body: [patient, where, 'محتاج تأكيد من العيادة'].filter(Boolean).join(' · ') }
          : { title: 'حجز جديد مؤكد', body: [patient, where].filter(Boolean).join(' · ') };
      case 'BOOKING_CANCELLED':
        return { title: 'حجز اتلغى', body: [patient, ref, d.reason ? `السبب: ${String(d.reason)}` : ''].filter(Boolean).join(' · ') };
      case 'BOOKING_RESCHEDULED':
        return {
          title: 'ميعاد الحجز اتغيّر',
          body: [patient, previous ? `كان ${previous}` : '', at ? `بقى ${at}` : ''].filter(Boolean).join(' · '),
        };
      case 'BOOKING_REMINDER':
        return { title: 'تذكير بميعاد قريب', body: [patient, where].filter(Boolean).join(' · ') };
      case 'MESSAGE_UNDELIVERED':
        return {
          title: 'رسالة ما وصلتش للمريض',
          body: [patient, ref, 'مقدرناش نبعتله رسالة الحجز، كلّمه على الرقم اللي في الحجز'].filter(Boolean).join(' · '),
        };
      default:
        return { title: 'تحديث على حجز', body: [patient, where].filter(Boolean).join(' · ') };
    }
  }

  private view(row: {
    id: string;
    type: string;
    createdAt: Date;
    data: Prisma.JsonValue;
    bookingId: string | null;
    organizationId: string;
    branchId: string | null;
    reads: Array<{ readAt: Date }>;
  }): StaffNotificationView {
    const data = (row.data ?? {}) as Record<string, unknown>;
    const { title, body } = this.render(row);
    return {
      id: row.id,
      type: row.type,
      title,
      body,
      createdAt: row.createdAt.toISOString(),
      read: row.reads.length > 0,
      bookingId: row.bookingId,
      publicReference: (data.publicReference as string) ?? null,
      organizationId: row.organizationId,
      branchId: row.branchId,
      data,
    };
  }

  /** Which notifications a member may see. Empty when they belong to no clinic. */
  private visibility(
    user: { memberships: Membership[] },
    organizationId?: string,
    branchId?: string,
  ): Prisma.StaffNotificationWhereInput[] {
    const memberships = user.memberships.filter((m) => !organizationId || m.organizationId === organizationId);
    if (organizationId && !memberships.length)
      throw new ForbiddenException({ code: 'INBOX_NOT_A_MEMBER_OF_THIS_CLINIC', message: 'Not a member of this clinic' });
    return memberships.map((m) => ({
      organizationId: m.organizationId,
      // A member tied to a branch sees that branch only; a clinic-wide member sees every branch.
      ...(m.branchId ? { branchId: m.branchId } : {}),
      ...(branchId ? { branchId } : {}),
      // A new member joins the clinic's bell, not its backlog: what happened before they were on the team was dealt
      // with by whoever was here, so it is not their unread. Without this a brand-new reception account opened the
      // bell to «٩٩+» on its first day.
      ...(m.joinedAt ? { createdAt: { gte: new Date(m.joinedAt) } } : {}),
    }));
  }

  private where(
    user: { id: string; memberships: Membership[] },
    q: { organizationId?: string; branchId?: string; unreadOnly?: boolean; before?: string },
  ): Prisma.StaffNotificationWhereInput {
    const or = this.visibility(user, q.organizationId, q.branchId);
    return {
      ...(or.length ? { OR: or } : { id: '00000000-0000-0000-0000-000000000000' }),
      ...(q.unreadOnly ? { reads: { none: { userId: user.id } } } : {}),
      ...(q.before ? { createdAt: { lt: new Date(q.before) } } : {}),
    };
  }

  async list(
    user: { id: string; memberships: Membership[] },
    q: { organizationId?: string; branchId?: string; unreadOnly?: boolean; before?: string; limit?: number },
  ) {
    const take = Math.min(Math.max(Number.isFinite(q.limit) ? Math.trunc(q.limit as number) : 30, 1), 100);
    if (q.before && Number.isNaN(Date.parse(q.before)))
      throw new BadRequestException({ code: 'INBOX_BEFORE_MUST_BE_AN_ISO_TIMESTAMP', message: 'before must be an ISO timestamp' });
    const where = this.where(user, q);
    const [rows, unreadCount] = await Promise.all([
      this.prisma.staffNotification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        select: {
          id: true,
          type: true,
          createdAt: true,
          data: true,
          bookingId: true,
          organizationId: true,
          branchId: true,
          reads: { where: { userId: user.id }, select: { readAt: true } },
        },
      }),
      this.prisma.staffNotification.count({
        where: { ...this.where(user, { ...q, before: undefined }), reads: { none: { userId: user.id } } },
      }),
    ]);
    return {
      unreadCount,
      items: rows.map((r) => this.view(r)),
      nextBefore: rows.length === take ? rows[rows.length - 1].createdAt.toISOString() : null,
    };
  }

  async count(user: { id: string; memberships: Membership[] }, organizationId?: string) {
    const unread = await this.prisma.staffNotification.count({
      where: { ...this.where(user, { organizationId }), reads: { none: { userId: user.id } } },
    });
    return { unread };
  }

  async markRead(user: { id: string; memberships: Membership[] }, id: string) {
    const row = await this.prisma.staffNotification.findFirst({
      where: { AND: [{ id }, { OR: this.visibility(user) }] },
      select: { id: true },
    });
    if (!row) throw new NotFoundException({ code: 'INBOX_NOTIFICATION_NOT_FOUND', message: 'Notification not found' });
    await this.prisma.staffNotificationRead.createMany({ data: [{ notificationId: id, userId: user.id }], skipDuplicates: true });
    const unread = await this.prisma.staffNotification.count({ where: { ...this.where(user, {}), reads: { none: { userId: user.id } } } });
    return { id, read: true, unreadCount: unread };
  }

  /** Marks every visible item read, or only the ones in the clinic (and branch) the panel is looking at. */
  async markAllRead(user: { id: string; memberships: Membership[] }, q: { organizationId?: string; branchId?: string }) {
    const rows = await this.prisma.staffNotification.findMany({
      where: { ...this.where(user, { ...q, unreadOnly: true }), reads: { none: { userId: user.id } } },
      select: { id: true },
      take: 500,
    });
    if (rows.length)
      await this.prisma.staffNotificationRead.createMany({
        data: rows.map((r) => ({ notificationId: r.id, userId: user.id })),
        skipDuplicates: true,
      });
    return {
      marked: rows.length,
      unreadCount: await this.prisma.staffNotification.count({ where: { ...this.where(user, {}), reads: { none: { userId: user.id } } } }),
    };
  }
}
