import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JobHeartbeatService } from '../common/job-heartbeat';
import { retentionDeletionEnabled } from './retention.policy';
import { RetentionService, type RetentionRun } from './retention.service';

/**
 * The retention pass: the job behind «بيانات الحجز: ٢٤ شهر من تاريخ الميعاد، وبعدها بتتمسح».
 *
 * A cadence rather than a clock time, for the same reason every other job here uses one: the free server sleeps when
 * nobody visits it, so a run fixed at 03:00 would be missed on most nights. Each pass asks the same question: what is
 * past the period now? So a night the instance slept through is caught up on the first pass after it wakes, and a
 * booking that crosses the line between two passes is picked up by the next one rather than waiting a day.
 *
 * Two modes, and the switch between them is the owner's:
 *   - **dry run**, the default: count and say so. Nothing is deleted while `RETENTION_DELETE_ENABLED` is anything but
 *     the exact string `true`, so the numbers can be read for as long as it takes to decide.
 *   - **delete**, when the switch is open: the same pass, in batches, with the counts written to the log and to the
 *     heartbeat the admin panel already shows.
 *
 * The pass never throws into the timer: a database that is asleep or a bucket that refuses a delete is a red beat and a
 * log line, and the next pass tries again.
 */
@Injectable()
export class RetentionJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RetentionJobs.name);
  private timer?: NodeJS.Timeout;
  private bootTimer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly retention: RetentionService,
    private readonly heartbeat: JobHeartbeatService,
  ) {}

  onModuleInit() {
    if (process.env.DISABLE_RETENTION_JOB === 'true') return;
    // Six hours: a booking crossing the line is not urgent to the minute, and a pass on a sleeping server still
    // happens four times a day of waking rather than once a night that may never come.
    this.timer = setInterval(() => void this.runOnce('cadence'), Number(process.env.RETENTION_INTERVAL_MS) || 6 * 3_600_000);
    this.timer.unref();
    this.bootTimer = setTimeout(() => void this.runOnce('boot'), Number(process.env.RETENTION_BOOT_DELAY_MS) || 5 * 60_000);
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
      const deleting = retentionDeletionEnabled();
      const run = await this.retention.run({ delete: deleting });
      this.logger.log(`retention pass trigger=${trigger} ${describe(run)}`);
      this.heartbeat.beat('data-retention', true, beat(run));
    } catch (error) {
      this.heartbeat.beat('data-retention', false, (error as Error).message);
      this.logger.error(`retention pass failed: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}

/** The line the operator reads in the log: what was counted, what was done, and what was deliberately left alone. */
export function describe(run: RetentionRun): string {
  const head = `mode=${run.mode} bookings ${run.bookings}, notes ${run.visitNotes}, attachments ${run.attachments}`;
  const dates = `oldest ${run.oldest ?? '-'}, newest ${run.newest ?? '-'}`;
  const kept = `kept-for-money ${run.keptForMoney}, profiles-left ${run.profilesLeftBehind}`;
  if (run.mode === 'dry-run') return `${head}, ${dates}, ${kept}, nothing deleted`;
  return `${head}, deleted ${run.deletedBookings} bookings and ${run.deletedAttachments} files in ${run.batches} batches, failed ${run.failedBookings}, ${kept}`;
}

/**
 * The short form for the heartbeat note, which the admin panel shows beside the job's name.
 *
 * It carries the counts and the oldest date on purpose: the owner reads «كام حجز هيتحذف وأقدمهم» from «حالة الأتمتة»
 * without opening a log. The panel is a display here, not a switch; opening the delete side stays a deploy.
 */
export function beat(run: RetentionRun): string {
  const oldest = run.oldest ? `, oldest ${run.oldest.slice(0, 10)}` : '';
  if (run.mode === 'dry-run') {
    return `dry-run: ${run.bookings} bookings, ${run.visitNotes} notes, ${run.attachments} files${oldest}`;
  }
  return `delete: ${run.deletedBookings} bookings, ${run.deletedAttachments} files, failed ${run.failedBookings}${oldest}`;
}
