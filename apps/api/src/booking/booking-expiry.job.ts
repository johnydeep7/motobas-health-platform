import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { BookingService } from './booking.service';

@Injectable()
export class BookingExpiryJob implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BookingExpiryJob.name);
  private timer?: NodeJS.Timeout;
  constructor(private readonly bookings: BookingService) {}
  onModuleInit() {
    if (process.env.DISABLE_BOOKING_EXPIRY_JOB === 'true') return;
    this.timer = setInterval(() => {
      this.bookings.expireStalePending().then(async (n) => { if (n) this.logger.log(`expired ${n} pending bookings`); const u = await this.bookings.expireUnpaidOnline(); if (u) this.logger.log(`cancelled ${u} unpaid online bookings`); }).catch((e) => this.logger.error(e));
    }, Number(process.env.EXPIRY_INTERVAL_MS) || 5 * 60_000);
    this.timer.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
}
