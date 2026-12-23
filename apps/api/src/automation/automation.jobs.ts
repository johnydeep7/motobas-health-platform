import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AutomationService, previousCairoDay } from './automation.service';
import { JobHeartbeatService } from '../common/job-heartbeat';

/**
 * Saves the daily digest of the day that just ended.
 *
 * It runs on a short cadence and is idempotent, because the free server sleeps when nobody visits it: a wake at
 * 07:00 would be missed. Instead every tick asks "is yesterday saved?" and fills the gap on the first tick after
 * the process comes back, so a missed day is caught up rather than lost.
 */
@Injectable()
export class AutomationJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AutomationJobs.name);
  private timer?: NodeJS.Timeout;
  private bootTimer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly automation: AutomationService,
    private readonly heartbeat: JobHeartbeatService,
  ) {}

  onModuleInit() {
    if (process.env.DISABLE_AUTOMATION_JOBS === 'true') return;
    const every = Number(process.env.AUTOMATION_INTERVAL_MS) || 10 * 60_000;
    this.timer = setInterval(() => void this.runOnce(), every);
    this.timer.unref();
    // A first look shortly after boot, so a deploy or a wake-up fills the gap without waiting for the interval.
    this.bootTimer = setTimeout(() => void this.runOnce(), Number(process.env.AUTOMATION_BOOT_DELAY_MS) || 20_000);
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
      const date = previousCairoDay();
      const saved = await this.automation.saveDigestIfMissing(date);
      this.heartbeat.beat('daily-digest', true, saved ? `saved ${date}` : `already saved ${date}`);
      if (saved) this.logger.log(`daily digest saved for ${date}`);
    } catch (e) {
      this.heartbeat.beat('daily-digest', false, (e as Error).message);
      this.logger.error(`daily digest failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
