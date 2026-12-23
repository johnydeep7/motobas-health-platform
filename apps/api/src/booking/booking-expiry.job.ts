import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { BookingService } from './booking.service';
import { JobHeartbeatService } from '../common/job-heartbeat';

@Injectable()
export class BookingExpiryJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BookingExpiryJob.name);
  private timer?: NodeJS.Timeout;
  constructor(
    private readonly bookings: BookingService,
    private readonly heartbeat: JobHeartbeatService,
  ) {}
  onModuleInit() {
    if (process.env.DISABLE_BOOKING_EXPIRY_JOB === 'true') return;
    this.timer = setInterval(
      () => {
        void (async () => {
          try {
            const n = await this.bookings.expireStalePending();
            if (n) this.logger.log(`expired ${n} pending bookings`);
            const u = await this.bookings.expireUnpaidOnline();
            if (u) this.logger.log(`cancelled ${u} unpaid online bookings`);
            // Kept times whose window ran out are marked as released here. The slot was already free the second the window
            // ended (every query compares the deadline with the clock), so this only keeps the record straight.
            const h = await this.bookings.releaseExpiredSlotHolds();
            if (h) this.logger.log(`released ${h} expired slot holds`);
            this.heartbeat.beat('booking-expiry', true, `expired ${n}, unpaid ${u}, holds ${h}`);
          } catch (e) {
            this.heartbeat.beat('booking-expiry', false, (e as Error).message);
            this.logger.error(e);
          }
        })();
      },
      Number(process.env.EXPIRY_INTERVAL_MS) || 5 * 60_000,
    );
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
