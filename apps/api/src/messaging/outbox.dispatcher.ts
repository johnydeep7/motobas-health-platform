import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MessagingProvider, RecipientNotReachableError } from './messaging.provider';
import { PushProvider } from './push.provider';
import { MAX_ATTEMPTS, NO_CHANNEL } from './outbox-state';
import { JobHeartbeatService } from '../common/job-heartbeat';
import { PATIENT_TEMPLATES } from './templates';
import { StaffInboxService } from '../inbox/staff-inbox.service';
import { isDeliverablePhone } from '../booking/phone';
import { sqlTable } from '../common/db-schema';

@Injectable()
export class OutboxDispatcher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxDispatcher.name);
  private timer?: NodeJS.Timeout;
  constructor(
    private readonly prisma: PrismaService,
    private readonly provider: MessagingProvider,
    private readonly push: PushProvider,
    private readonly heartbeat: JobHeartbeatService,
    private readonly inbox: StaffInboxService,
  ) {}

  onModuleInit() {
    if (process.env.DISABLE_OUTBOX_DISPATCHER === 'true') return;
    this.timer = setInterval(() => void this.tick(), Number(process.env.OUTBOX_INTERVAL_MS) || 30_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.kickTimer) clearTimeout(this.kickTimer);
  }

  private kickTimer?: NodeJS.Timeout;

  /**
   * Run one dispatch pass now instead of waiting for the next tick. The clinic's bell is fed from the same outbox row,
   * so a 30 second interval meant a receptionist heard about a booking half a minute after the patient made it.
   * A pass scheduled here is coalesced: while one is pending, more kicks do not queue more passes, so a burst of
   * bookings costs one pass rather than one per booking. The interval stays as the safety net for reminders and retries.
   */
  kick(delayMs = 250): void {
    if (process.env.DISABLE_OUTBOX_DISPATCHER === 'true' || this.kickTimer) return;
    this.kickTimer = setTimeout(() => {
      this.kickTimer = undefined;
      void this.dispatchBatch()
        .then((sent) => this.heartbeat.beat('notification-outbox', true, `kicked, sent ${sent}`))
        .catch((e) => {
          this.heartbeat.beat('notification-outbox', false, (e as Error).message);
          this.logger.error(e);
        });
    }, delayMs);
    this.kickTimer.unref();
  }

  /** One pass: queue what became due, then send what is queued. The result is reported as a heartbeat either way. */
  private async tick(): Promise<void> {
    try {
      const queued = await this.enqueueReminders();
      const sent = await this.dispatchBatch();
      this.heartbeat.beat(
        'notification-outbox',
        true,
        `queued ${queued}, sent ${sent}${this.provider.canDeliver ? '' : ' (no channel configured)'}`,
      );
    } catch (e) {
      this.heartbeat.beat('notification-outbox', false, (e as Error).message);
      this.logger.error(e);
    }
  }

  /**
   * Queues one reminder for each confirmed booking that starts within REMINDER_HOURS (default 24).
   * The event key includes the start time, so a rescheduled booking gets a fresh reminder and a booking never gets two for the same time.
   * A booking made less than REMINDER_MIN_AGE_HOURS ago is skipped: the patient has just had the confirmation, and a
   * "reminder" minutes later reads like a duplicate. It is still picked up on a later pass while the visit is in range.
   */
  async enqueueReminders(): Promise<number> {
    const hours = Number(process.env.REMINDER_HOURS) || 24;
    const rawMinAge = process.env.REMINDER_MIN_AGE_HOURS;
    const parsedMinAge = rawMinAge === undefined || rawMinAge.trim() === '' ? NaN : Number(rawMinAge);
    // 0 is a valid setting (no minimum age), so only an unset, blank or invalid value falls back to the default of 3.
    const minAgeHours = Number.isFinite(parsedMinAge) && parsedMinAge >= 0 ? parsedMinAge : 3;
    const now = new Date();
    const due = await this.prisma.booking.findMany({
      where: {
        status: 'CONFIRMED',
        confirmedStartAt: { gt: now, lte: new Date(now.getTime() + hours * 3_600_000) },
        createdAt: { lte: new Date(now.getTime() - minAgeHours * 3_600_000) },
      },
      select: { id: true, confirmedStartAt: true },
      take: 200,
    });
    let n = 0;
    for (const b of due) {
      const r = await this.prisma.notificationOutbox.createMany({
        data: [
          {
            eventKey: `BOOKING_REMINDER:${b.id}:${b.confirmedStartAt!.getTime()}`,
            eventType: 'BOOKING_REMINDER',
            aggregateType: 'BOOKING',
            aggregateId: b.id,
            payload: {},
          },
        ],
        skipDuplicates: true,
      });
      n += r.count;
    }
    return n;
  }

  /** Claims rows with SKIP LOCKED so several API instances never double-send. Returns number sent. */
  async dispatchBatch(limit = 20): Promise<number> {
    let sent = 0;
    const rows = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM ${Prisma.raw(sqlTable('notification_outbox'))}
        WHERE processed_at IS NULL AND available_at <= NOW() AND attempt_count < ${MAX_ATTEMPTS}
        ORDER BY created_at LIMIT ${limit} FOR UPDATE SKIP LOCKED`);
      const ids = claimed.map((r) => r.id);
      // Push availability forward so concurrent dispatchers skip these rows while we send.
      if (ids.length)
        await tx.notificationOutbox.updateMany({ where: { id: { in: ids } }, data: { availableAt: new Date(Date.now() + 2 * 60_000) } });
      return ids;
    });
    for (const id of rows) {
      const item = await this.prisma.notificationOutbox.findUnique({ where: { id } });
      if (!item) continue;
      // The clinic's bell is fed from this same outbox row, before any delivery attempt: an in-app notification must
      // exist even when no messaging channel does, because that is the only way the clinic hears about the booking.
      await this.inbox.recordFromOutbox(item).catch((e) => this.logger.warn(`staff inbox: ${(e as Error).message}`));
      // The clinic's phone is a staff surface, not a patient message: the push goes out whether or not a patient
      // messaging channel exists, or a clinic whose only channel is the app never hears about a booking at all.
      // Best-effort and before the delivery gate below, so a push failure cannot change how the message is recorded.
      if (item.eventType === 'BOOKING_CREATED' && item.aggregateType === 'BOOKING') {
        await this.pushToStaff(item.aggregateId).catch((e) => this.logger.warn(`push failed: ${(e as Error).message}`));
      }
      // Nothing can leave the building without a channel. Record that once instead of burning six retries on it,
      // so the operations panel can say plainly that patient messages have nowhere to go, and the clinic's bell can
      // tell staff to call the patient.
      if (!this.provider.canDeliver) {
        await this.prisma.notificationOutbox.update({
          where: { id },
          data: { processedAt: new Date(), attemptCount: { increment: 1 }, lastError: NO_CHANNEL },
        });
        await this.inbox.recordUndelivered(item, NO_CHANNEL).catch((e) => this.logger.warn(`staff inbox: ${(e as Error).message}`));
        continue;
      }
      try {
        if (item.aggregateType === 'BOOKING' && PATIENT_TEMPLATES[item.eventType]) {
          const b = await this.prisma.booking.findUnique({
            where: { id: item.aggregateId },
            select: { publicReference: true, patientPhoneSnapshot: true, confirmedStartAt: true },
          });
          // A booking whose patient erased their details carries a placeholder instead of a number. Nothing is sent,
          // and the row is still marked processed below so it does not retry for ever.
          if (b && isDeliverablePhone(b.patientPhoneSnapshot)) {
            const when = b.confirmedStartAt
              ? `الميعاد: ${b.confirmedStartAt.toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short' })}.`
              : '';
            await this.provider.send({
              to: b.patientPhoneSnapshot,
              channel: 'WHATSAPP',
              kind: 'NOTIFICATION',
              text: PATIENT_TEMPLATES[item.eventType].replace('{ref}', b.publicReference).replace('{when}', when).trim(),
            });
          }
        }
        await this.prisma.notificationOutbox.update({
          where: { id },
          data: { processedAt: new Date(), attemptCount: { increment: 1 }, lastError: null },
        });
        sent += 1;
      } catch (e) {
        // "This patient cannot be reached on the configured channel" is the provider's own answer, whatever the
        // channel is. It is not retried: the patient has to link the channel first, and the clinic is told to call.
        const unreachable = e instanceof RecipientNotReachableError ? e : null;
        const reason = unreachable ? `patient not reachable on ${unreachable.provider}` : String((e as Error).message);
        await this.inbox.recordUndelivered(item, reason).catch((err) => this.logger.warn(`staff inbox: ${(err as Error).message}`));
        if (unreachable) {
          await this.prisma.notificationOutbox.update({
            where: { id },
            data: { processedAt: new Date(), attemptCount: { increment: 1 }, lastError: reason },
          });
          continue;
        }
        const attempts = item.attemptCount + 1;
        await this.prisma.notificationOutbox.update({
          where: { id },
          data: {
            attemptCount: attempts,
            lastError: String((e as Error).message).slice(0, 500),
            availableAt: new Date(Date.now() + Math.min(2 ** attempts, 60) * 60_000),
          },
        });
      }
    }
    return sent;
  }

  /** Best-effort: never blocks or retries the patient message. */
  private async pushToStaff(bookingId: string) {
    if (!this.push.enabled) return;
    const b = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        mode: true,
        branchId: true,
        branchService: { select: { doctor: { select: { userId: true } }, branch: { select: { organizationId: true } } } },
      },
    });
    if (!b) return;
    const members = await this.prisma.organizationMembership.findMany({
      where: {
        organizationId: b.branchService.branch.organizationId,
        status: 'ACTIVE',
        OR: [{ branchId: null }, { branchId: b.branchId }],
        role: { in: ['OWNER', 'MANAGER', 'RECEPTION'] },
      },
      select: { userId: true },
    });
    const userIds = new Set(members.map((m) => m.userId));
    if (b.branchService.doctor?.userId) userIds.add(b.branchService.doctor.userId);
    const devices = await this.prisma.deviceToken.findMany({ where: { userId: { in: [...userIds] } }, select: { token: true } });
    const dead = await this.push.send(
      devices.map((d) => ({
        to: d.token,
        title: b.mode === 'REQUEST' ? 'طلب حجز جديد' : 'حجز جديد',
        body: 'افتح التطبيق لمراجعة التفاصيل.',
        data: { type: 'booking', bookingId: b.id },
      })),
    );
    if (dead.length) await this.prisma.deviceToken.deleteMany({ where: { token: { in: dead } } });
  }
}
