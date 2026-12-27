import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JobHeartbeatService } from '../common/job-heartbeat';
import { WaitlistService } from './waitlist.service';

/**
 * The minute's sweep for «قايمة الانتظار»: an offer whose window ran out stops keeping its time, and the time goes on to
 * the next people in line before it returns to everyone.
 *
 * A minute is the resolution the product promises — a patient is told «عندك ربع ساعة» — so a sweep that runs late only
 * delays the next person's notification, never the patient's own window: every read compares the deadline with the clock
 * whether this runs or not.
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
      Number(process.env.WAITLIST_INTERVAL_MS) || 60_000,
    );
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
