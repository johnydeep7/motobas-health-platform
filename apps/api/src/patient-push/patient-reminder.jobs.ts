import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JobHeartbeatService } from '../common/job-heartbeat';
import { PlatformRulesService } from '../platform-rules/platform-rules.service';
import { PrismaService } from '../prisma/prisma.service';
import { PatientPushService } from './patient-push.service';
import { DEFAULT_REMINDER_WINDOW, cairoMinuteOfDay, queueSoonTargets, reminderDecision, type ReminderWindow } from './reminder-window';
import { cairoDayStart } from '../directory/open-now';

/**
 * The free patient reminders, on a short cadence rather than at fixed clock times.
 *
 * The keep-alive monitors bring this instance up at 09:05 Cairo and pause it at 20:00, so a pass can arrive after a
 * night asleep. Every pass asks "which confirmed appointments are inside a reminder window right now?"; the windows
 * themselves (reminder-window.ts) keep the evening reminder inside the warm stretch and refuse a reminder that has
 * become too close to be useful. The first pass after boot is the catch-up: it is what sends an hour-before reminder
 * that came due overnight, and what records a documented skip when the appointment is already too near.
 *
 * Every decision that ends in a skip worth knowing about is logged as one line with a stable `patient-reminder` prefix,
 * so a missed reminder is visible in the Render logs instead of silent. A booking with no browser subscribed costs one
 * query and sends nothing.
 */
@Injectable()
export class PatientReminderJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PatientReminderJobs.name);
  private timer?: NodeJS.Timeout;
  private bootTimer?: NodeJS.Timeout;
  private running = false;
  /** Skips already logged in this process, so a ten-minute cadence does not repeat the same line every pass. */
  private readonly loggedSkips = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PatientPushService,
    private readonly heartbeat: JobHeartbeatService,
    private readonly rules: PlatformRulesService,
  ) {}

  /**
   * The windows as the owner set them in «قواعد المنصة». A read that fails keeps the shipped windows rather than
   * sending a reminder at a time he closed, and a pass without a reminder is cheaper than a wrong one.
   */
  private async window(): Promise<ReminderWindow> {
    try {
      const rules = await this.rules.get();
      return {
        fromMinute: rules.reminderFromMinute,
        toMinute: rules.reminderToMinute,
        eveningFromMinute: rules.eveningFromMinute,
        eveningToMinute: rules.eveningToMinute,
        minLeadMinutes: rules.reminderMinLeadMinutes,
      };
    } catch {
      return DEFAULT_REMINDER_WINDOW;
    }
  }

  onModuleInit() {
    if (process.env.DISABLE_PATIENT_REMINDERS === 'true') return;
    this.timer = setInterval(() => void this.runOnce('cadence'), Number(process.env.PATIENT_REMINDER_INTERVAL_MS) || 10 * 60_000);
    this.timer.unref();
    // The catch-up pass: what became due while the instance was asleep is decided here, once, shortly after boot.
    this.bootTimer = setTimeout(() => void this.runOnce('boot'), Number(process.env.PATIENT_REMINDER_BOOT_DELAY_MS) || 45_000);
    this.bootTimer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.bootTimer) clearTimeout(this.bootTimer);
  }

  async runOnce(trigger: 'boot' | 'cadence' = 'cadence'): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      if (!this.push.enabled) {
        this.heartbeat.beat('patient-reminders', true, 'web push not configured');
        return;
      }
      const now = new Date();
      const cairoMinute = cairoMinuteOfDay(now);
      const window = await this.window();
      // One pass covers both windows: the evening reminder is at most twenty hours out, the last one ninety minutes.
      const due = await this.prisma.booking.findMany({
        where: { status: 'CONFIRMED', confirmedStartAt: { gt: now, lte: new Date(now.getTime() + 21 * 3_600_000) } },
        select: { id: true, confirmedStartAt: true, publicReference: true },
        orderBy: { confirmedStartAt: 'asc' },
        take: 200,
      });
      let sent = 0;
      let tooClose = 0;
      let quiet = 0;
      for (const b of due) {
        if (!b.confirmedStartAt) continue;
        const decision = reminderDecision(b.confirmedStartAt, now, cairoMinute, window);
        if (!decision.kind) {
          if (decision.reason === 'too-close') tooClose += 1;
          else if (decision.reason === 'quiet-hours') quiet += 1;
          if (decision.reason === 'too-close') this.logSkipOnce(`${b.id}:too-close`, b.publicReference, b.confirmedStartAt, now, trigger);
          continue;
        }
        const pushed = await this.push.send(b.id, decision.kind);
        if (pushed > 0) {
          sent += pushed;
          this.logger.log(`patient-reminder sent kind=${decision.kind} booking=${b.publicReference} devices=${pushed} trigger=${trigger}`);
        }
      }
      // «فاضل ٣ على دورك»: the first three of the day's remaining turns at each branch are told once, on the same pass.
      const soon = await this.queueSoonPass(now, trigger);
      const summary = `trigger=${trigger} checked ${due.length}, sent ${sent}, too-close ${tooClose}, quiet ${quiet}, queue-soon ${soon.sent}/${soon.checked}`;
      this.logger.log(`patient-reminder pass ${summary} warmMinute=${cairoMinute}`);
      this.heartbeat.beat('patient-reminders', true, summary);
    } catch (e) {
      this.heartbeat.beat('patient-reminders', false, (e as Error).message);
      this.logger.error(`patient-reminder pass failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  /**
   * «فاضل ٣ على دورك»: at each branch, the next three turns of the day are told once that their turn is close.
   *
   * The order is the clinic's own list — the same order the waiting screen draws — so the count a patient is told is the
   * count the clinic sees. Only bookings still ahead are counted, only devices that have not been told for this visit
   * are sent to, and a branch with nothing left costs one query and sends nothing.
   */
  private async queueSoonPass(now: Date, trigger: 'boot' | 'cadence'): Promise<{ checked: number; sent: number }> {
    const dayStart = cairoDayStart(now);
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    const rows = await this.prisma.booking.findMany({
      where: { status: { in: ['CONFIRMED', 'CHECKED_IN'] }, confirmedStartAt: { gte: now, lt: dayEnd } },
      select: { id: true, branchId: true, publicReference: true, confirmedStartAt: true },
      orderBy: [{ branchId: 'asc' }, { confirmedStartAt: 'asc' }],
      take: 500,
    });
    const targets = queueSoonTargets(rows);
    let sent = 0;
    for (const row of targets) {
      const pushed = await this.push.send(row.id, 'QUEUE_SOON');
      if (pushed > 0) {
        sent += pushed;
        this.logger.log(`queue-soon sent booking=${row.publicReference} devices=${pushed} trigger=${trigger}`);
      }
    }
    return { checked: targets.length, sent };
  }

  /** One line per booking that lost its reminder to the sleep window, so the skip can be read and explained later. */
  private logSkipOnce(key: string, reference: string, start: Date, now: Date, trigger: 'boot' | 'cadence') {
    if (this.loggedSkips.has(key)) return;
    this.loggedSkips.add(key);
    const leadMinutes = Math.round((start.getTime() - now.getTime()) / 60_000);
    this.logger.warn(
      `patient-reminder skipped booking=${reference} reason=too-close leadMinutes=${leadMinutes} trigger=${trigger} ` +
        `start=${start.toISOString()} note=appointment inside the ${30}-minute lead or the reminder window was lost to the sleep stretch`,
    );
  }
}
