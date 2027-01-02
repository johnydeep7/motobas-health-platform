import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JobHeartbeatService } from '../common/job-heartbeat';
import { WaitlistService } from './waitlist.service';

/**
 * The sweep for «قايمة الانتظار»: an offer whose window ran out stops keeping its time, and the time goes on to
 * the next people in line before it returns to everyone.
 *
 * Five minutes, not one: every pass opens a connection and resets Neon's five-minute idle timer, so a faster cadence
 * keeps the free database awake around the clock. A sweep that runs late only delays the next person's notification,
 * never the patient's own window: every read compares the deadline with the clock whether this runs or not.
 */
@Injectable()
export class WaitlistJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WaitlistJobs.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly waitlist: WaitlistService,
    private readonly heartbeat: JobHeartbeatService,
  ) {}

  onModuleInit() {
    if (process.env.DISABLE_WAITLIST_JOB === 'true') return;
    this.timer = setInterval(
      () => {
        void (async () => {
          try {
            const { expired, offered } = await this.waitlist.sweep();
            if (expired || offered) this.logger.log(`waitlist: expired ${expired}, offered ${offered}`);
            this.heartbeat.beat('waitlist-offers', true, `expired ${expired}, offered ${offered}`);
          } catch (e) {
            this.heartbeat.beat('waitlist-offers', false, (e as Error).message);
            this.logger.error(e);
          }
        })();
      },
      Number(process.env.WAITLIST_INTERVAL_MS) || 5 * 60_000,
    );
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
