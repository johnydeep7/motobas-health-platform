import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JobHeartbeatService } from '../common/job-heartbeat';
import { PrismaService } from '../prisma/prisma.service';
import { PatientPushService } from './patient-push.service';
import { cairoHour, reminderKindFor } from './reminder-window';

/**
 * The free patient reminders, on a short cadence rather than at fixed clock times.
 *
 * The free API host sleeps when nobody visits it, so a job that woke at 20:00 would simply be missed. Every pass asks
 * "which confirmed appointments are inside a reminder window right now?" and sends those; a pass that arrives late
 * sends nothing rather than something wrong, and the next window still catches the patient. A booking with no browser
 * subscribed costs one query and sends nothing.
 */
@Injectable()
export class PatientReminderJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PatientReminderJobs.name);
  private timer?: NodeJS.Timeout;
  private bootTimer?: NodeJS.Timeout;
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly push: PatientPushService, private readonly heartbeat: JobHeartbeatService) {}

  onModuleInit() {
    if (process.env.DISABLE_PATIENT_REMINDERS === 'true') return;
    this.timer = setInterval(() => void this.runOnce(), Number(process.env.PATIENT_REMINDER_INTERVAL_MS) || 10 * 60_000);
    this.timer.unref();
    // A first look shortly after boot, so a deploy or a wake-up sends what became due while the server was asleep.
    this.bootTimer = setTimeout(() => void this.runOnce(), Number(process.env.PATIENT_REMINDER_BOOT_DELAY_MS) || 45_000);
    this.bootTimer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.bootTimer) clearTimeout(this.bootTimer);
  }

  async runOnce(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      if (!this.push.enabled) {
        this.heartbeat.beat('patient-reminders', true, 'web push not configured');
        return;
      }
      const now = new Date();
      const hour = cairoHour(now);
      // One pass covers both windows: the evening reminder is at most twenty hours out, the last one ninety minutes.
      const due = await this.prisma.booking.findMany({
        where: { status: 'CONFIRMED', confirmedStartAt: { gt: now, lte: new Date(now.getTime() + 21 * 3_600_000) } },
        select: { id: true, confirmedStartAt: true },
        orderBy: { confirmedStartAt: 'asc' },
        take: 200,
      });
      let sent = 0;
      for (const b of due) {
        if (!b.confirmedStartAt) continue;
        const kind = reminderKindFor(b.confirmedStartAt, now, hour);
        if (!kind) continue;
        sent += await this.push.send(b.id, kind);
      }
      this.heartbeat.beat('patient-reminders', true, `checked ${due.length}, sent ${sent}`);
    } catch (e) {
      this.heartbeat.beat('patient-reminders', false, (e as Error).message);
      this.logger.error(`patient reminders failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
