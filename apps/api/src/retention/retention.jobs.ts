import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { JobHeartbeatService } from '../common/job-heartbeat';
import { RetentionAccountsService, type AccountRetentionRun } from './retention.accounts.service';
import { RetentionMessagesService, type MessageRetentionRun } from './retention.messages.service';
import { retentionDeletionEnabled } from './retention.policy';
import { RetentionService, type RetentionRun } from './retention.service';

/**
 * The retention pass: the job behind the three periods the published privacy policy states (§11).
 *
 *   1. bookings, their visit notes and their attachments — 24 months from the appointment;
 *   2. contact and partner messages and «طلبات الاستلام» — 12 months from the last reply;
 *   3. staff accounts — 90 days after the last membership was revoked.
 *
 * A cadence rather than a clock time, for the same reason every other job here uses one: the free server sleeps when
 * nobody visits it, so a run fixed at 03:00 would be missed on most nights. Each pass asks the same question: what is
 * past its period now? So a night the instance slept through is caught up on the first pass after it wakes.
 *
 * Two modes, one switch for all three rules, and deletion is the one the job does by default because §11 of the
 * published policy promises it:
 *   - **delete**: the passes, in batches, with the counts written to the log and to the heartbeat the admin panel shows.
 *   - **dry run**, only when `RETENTION_DELETE_ENABLED=false`: count and say so, and delete nothing. The owner keeps
 *     the switch for the day the numbers need watching; leaving it unset is what the policy asks for.
 *
 * One rule failing does not stop the others: a database that is asleep or a bucket that refuses a delete is a red beat
 * and a log line, and the next pass tries again.
 */
@Injectable()
export class RetentionJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RetentionJobs.name);
  private timer?: NodeJS.Timeout;
  private bootTimer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly retention: RetentionService,
    private readonly messages: RetentionMessagesService,
    private readonly accounts: RetentionAccountsService,
    private readonly heartbeat: JobHeartbeatService,
  ) {}

  onModuleInit() {
    if (process.env.DISABLE_RETENTION_JOB === 'true') return;
    // Six hours: a row crossing the line is not urgent to the minute, and a pass on a sleeping server still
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
    const deleting = retentionDeletionEnabled();
    const failures: string[] = [];

    const attempt = async <T>(name: string, work: () => Promise<T>, log: (result: T) => void): Promise<T | null> => {
      try {
        const result = await work();
        log(result);
        return result;
      } catch (error) {
        failures.push(`${name}: ${(error as Error).message}`);
        this.logger.error(`retention ${name} pass failed: ${(error as Error).message}`);
        return null;
      }
    };

    try {
      const bookings = await attempt(
        'bookings',
        () => this.retention.run({ delete: deleting }),
        (run) => this.logger.log(`retention pass trigger=${trigger} ${describe(run)}`),
      );
      const messages = await attempt(
        'messages',
        () => this.messages.run({ delete: deleting }),
        (run) => this.logger.log(`retention pass trigger=${trigger} ${describeMessages(run)}`),
      );
      const accounts = await attempt(
        'accounts',
        () => this.accounts.run({ delete: deleting }),
        (run) => this.logger.log(`retention pass trigger=${trigger} ${describeAccounts(run)}`),
      );

      const note = beat(bookings, messages, accounts, failures);
      this.heartbeat.beat('data-retention', failures.length === 0, note);
      if (failures.length > 0) this.logger.error(`retention pass trigger=${trigger} failed: ${failures.join('; ')}`);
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

/** The same line for the 12-month rule: the two tables, the dates, and the rows with no reply that stay. */
export function describeMessages(run: MessageRetentionRun): string {
  const head = `mode=${run.mode} messages ${run.messages} (contact ${run.contact}, partner ${run.partner}), claims ${run.claims}`;
  const kept = `no-reply-aged ${run.unanswered} messages and ${run.undecidedClaims} claims`;
  if (run.mode === 'dry-run') return `${head}, oldest ${run.oldest ?? '-'}, ${kept}, nothing deleted`;
  return `${head}, deleted ${run.deletedMessages} messages and ${run.deletedClaims} claims in ${run.batches} batches, ${kept}`;
}

/** The same line for the 90-day rule: what went, and the two kinds of account held back on purpose. */
export function describeAccounts(run: AccountRetentionRun): string {
  const head = `mode=${run.mode} accounts ${run.accounts} (memberships ${run.memberships})`;
  const held = `held-patient ${run.heldPatientAccounts}, held-owner ${run.heldOwnerAccounts}`;
  if (run.mode === 'dry-run') return `${head}, oldest-revoked ${run.oldest ?? '-'}, ${held}, nothing deleted`;
  return `${head}, deleted ${run.deletedAccounts} accounts in ${run.batches} batches, failed ${run.failedAccounts}, ${held}`;
}

/**
 * The short form for the heartbeat note, which the admin panel shows beside the job's name.
 *
 * It carries the counts and the oldest date on purpose: the owner reads «كام صف هيتحذف وأقدمهم» from «حالة الأتمتة»
 * without opening a log. In a delete pass it carries what went, so a pass that deleted nothing is visible as such. When
 * every rule failed there are no counts to show and the note is the reason instead, which is what the panel needs then.
 * The panel is a display here, not a switch; opening the delete side stays a deploy.
 */
export function beat(
  bookings: RetentionRun | null,
  messages?: MessageRetentionRun | null,
  accounts?: AccountRetentionRun | null,
  failures: string[] = [],
): string {
  const parts: string[] = [];
  if (bookings) {
    parts.push(
      bookings.mode === 'delete' ? `${bookings.deletedBookings} bookings` : `${bookings.bookings} bookings`,
      ...(bookings.mode === 'delete'
        ? [`${bookings.deletedAttachments} files`, `failed ${bookings.failedBookings}`]
        : [`${bookings.visitNotes} notes`, `${bookings.attachments} files`]),
    );
  }
  if (messages)
    parts.push(
      `${messages.mode === 'delete' ? messages.deletedMessages : messages.messages} messages`,
      `${messages.mode === 'delete' ? messages.deletedClaims : messages.claims} claims`,
    );
  if (accounts) {
    parts.push(`${accounts.mode === 'delete' ? accounts.deletedAccounts : accounts.accounts} accounts`);
    // The two kinds of account held back on purpose are on the note, not only in the log: a number that only appears in
    // a log nobody reads is a backlog that grows in silence.
    if (accounts.heldPatientAccounts > 0) parts.push(`held-patient ${accounts.heldPatientAccounts}`);
    if (accounts.heldOwnerAccounts > 0) parts.push(`held-owner ${accounts.heldOwnerAccounts}`);
  }
  if (parts.length === 0) {
    // Nothing was counted at all: the note is the failure itself, so a red beat says why in the panel.
    return failures.length > 0 ? failures[0].replace(/^[a-z]+: /, '') : 'nothing to report';
  }
  const mode = bookings?.mode ?? messages?.mode ?? accounts?.mode ?? 'dry-run';
  const oldest = bookings?.oldest ?? messages?.oldest ?? accounts?.oldest;
  const head = `${mode}: ${parts.join(', ')}${oldest ? `, oldest ${oldest.slice(0, 10)}` : ''}`;
  return failures.length > 0 ? `${head}, failed ${failures.length}` : head;
}
