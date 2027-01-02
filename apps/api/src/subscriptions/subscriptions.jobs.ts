import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JobHeartbeatService } from '../common/job-heartbeat';
import { SubscriptionsService } from './subscriptions.service';

/**
 * The daily pass of «الماكينة التجارية»: an ACTIVE period that reached its end goes to GRACE, and a GRACE period that ran
 * out goes to SUSPENDED. A cadence rather than a clock time, like every other job here: the free server sleeps when
 * nobody visits it, so each pass simply asks what is due now and catches up on the first pass after it wakes.
 */
@Injectable()
export class SubscriptionsJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SubscriptionsJobs.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly subscriptions: SubscriptionsService,
    private readonly heartbeat: JobHeartbeatService,
  ) {}

  onModuleInit() {
    if (process.env.DISABLE_SUBSCRIPTION_JOB === 'true') return;
    this.timer = setInterval(() => void this.runOnce(), Number(process.env.SUBSCRIPTION_INTERVAL_MS) || 6 * 3_600_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async runOnce(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const { movedToGrace, suspended } = await this.subscriptions.sweep();
      this.heartbeat.beat('subscriptions', true, `to grace ${movedToGrace}, suspended ${suspended}`);
      if (movedToGrace || suspended) this.logger.log(`subscriptions: to grace ${movedToGrace}, suspended ${suspended}`);
    } catch (e) {
      this.heartbeat.beat('subscriptions', false, (e as Error).message);
      this.logger.error(e);
    } finally {
      this.running = false;
    }
  }
}
