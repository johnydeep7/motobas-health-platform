import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JobHeartbeatService } from '../common/job-heartbeat';
import { VisitFollowUpsService } from './visit-follow-ups.service';

/**
 * The follow-up reminders, on a short cadence rather than at a fixed clock time.
 *
 * The free server sleeps when nobody visits it, so a wake at 09:00 would be missed. Every pass asks "which follow-ups
 * are due today or earlier and were never sent?" and sends those; a day the instance slept through is caught up on the
 * first pass after it wakes, and a reminder that found no browser subscribed is retried on the next pass rather than
 * being lost. Nothing is sent twice: the row is marked the moment a push went out.
 */
@Injectable()
export class VisitFollowUpJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(VisitFollowUpJobs.name);
  private timer?: NodeJS.Timeout;
  private bootTimer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly followUps: VisitFollowUpsService,
    private readonly heartbeat: JobHeartbeatService,
  ) {}

  onModuleInit() {
    if (process.env.DISABLE_FOLLOW_UP_JOBS === 'true') return;
    this.timer = setInterval(() => void this.runOnce('cadence'), Number(process.env.FOLLOW_UP_INTERVAL_MS) || 10 * 60_000);
    this.timer.unref();
    this.bootTimer = setTimeout(() => void this.runOnce('boot'), Number(process.env.FOLLOW_UP_BOOT_DELAY_MS) || 90_000);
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
      const result = await this.followUps.sendDue();
      const summary = `trigger=${trigger} checked ${result.checked}, sent ${result.sent}, no-device ${result.skipped}`;
      this.logger.log(`follow-up pass ${summary}`);
      this.heartbeat.beat('visit-follow-ups', true, summary);
    } catch (error) {
      this.heartbeat.beat('visit-follow-ups', false, (error as Error).message);
      this.logger.error(`follow-up pass failed: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
