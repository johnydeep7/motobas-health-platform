import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AuditActorType } from '../generated/prisma/client';
import { AdminPushService } from '../admin-alerts/admin-push.service';
import { JobHeartbeatService } from '../common/job-heartbeat';
import { PrismaService } from '../prisma/prisma.service';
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
 * Deletion is what the job does, because §11 of the published policy promises it. `RETENTION_DELETE_ENABLED=false` is
 * the owner's way to hold it back, and the dry run that switch produces is what the panel has always shown.
 *
 * **Nothing is deleted before the owner hears about it.** A delete pass counts first; if anything is past its line, the
 * job writes a notice in the audit log and pushes it to his phone, and it waits. Only a pass at least
 * `RETENTION_NOTICE_DAYS` after that notice deletes, and it says afterwards what it deleted. A job that removes a
 * patient's history on its own is a job whose only witness is that notice, and a bug in one of the three rules would
 * otherwise run for months before anybody noticed.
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
    private readonly prisma: PrismaService,
    private readonly push: AdminPushService,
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
    const failures: string[] = [];

    try {
      const counted = await this.passes(false, failures);
      if (failures.length > 0) {
        this.heartbeat.beat('data-retention', false, beat(...counted, failures));
        this.logger.error(`retention pass trigger=${trigger} failed: ${failures.join('; ')}`);
        return;
      }
      if (!retentionDeletionEnabled()) {
        this.heartbeat.beat('data-retention', true, beat(...counted, []));
        this.logger.log(`retention pass trigger=${trigger} ${describeAll(counted)}`);
        return;
      }

      const gate = await this.deletionGate(counted);
      if (!gate.allowed) {
        this.heartbeat.beat('data-retention', true, `${beat(...counted, [])} · ${gate.note}`.slice(0, 200));
        this.logger.log(`retention pass trigger=${trigger} held: ${gate.note}`);
        return;
      }

      const deleted = await this.passes(true, failures);
      await this.reportDeleted(deleted);
      this.heartbeat.beat('data-retention', failures.length === 0, beat(...deleted, failures));
      this.logger.log(`retention pass trigger=${trigger} ${describeAll(deleted)}`);
      if (failures.length > 0) this.logger.error(`retention pass trigger=${trigger} failed: ${failures.join('; ')}`);
    } finally {
      this.running = false;
    }
  }

  /** The three rules, in order, in one mode. Each one that fails is noted and the rest still run. */
  private async passes(
    remove: boolean,
    failures: string[],
  ): Promise<[RetentionRun | null, MessageRetentionRun | null, AccountRetentionRun | null]> {
    const attempt = async <T>(name: string, work: () => Promise<T>): Promise<T | null> => {
      try {
        return await work();
      } catch (error) {
        failures.push(`${name}: ${(error as Error).message}`);
        return null;
      }
    };
    const bookings = await attempt('bookings', () => this.retention.run({ delete: remove }));
    const messages = await attempt('messages', () => this.messages.run({ delete: remove }));
    const accounts = await attempt('accounts', () => this.accounts.run({ delete: remove }));
    return [bookings, messages, accounts];
  }

  /**
   * May this pass delete, and what does the owner need to hear first?
   *
   * The clock is the audit log, not memory: the free instance restarts, and a notice that only lived in a process would
   * be forgotten with it. A notice is "current" while no completed deletion is newer than it, so one notice covers one
   * deletion and the next batch starts the wait again.
   */
  private async deletionGate([bookings, messages, accounts]: [
    RetentionRun | null,
    MessageRetentionRun | null,
    AccountRetentionRun | null,
  ]): Promise<{ allowed: boolean; note: string }> {
    const counts = {
      bookings: bookings?.bookings ?? 0,
      messages: (messages?.messages ?? 0) + (messages?.claims ?? 0),
      accounts: accounts?.accounts ?? 0,
    };
    if (counts.bookings + counts.messages + counts.accounts === 0) return { allowed: false, note: 'nothing past its period' };

    const [notice, done] = await Promise.all([
      this.prisma.auditLog.findFirst({
        where: { action: RETENTION_NOTICE_ACTION },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      this.prisma.auditLog.findFirst({
        where: { action: RETENTION_DELETED_ACTION },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
    ]);
    const pendingSince = notice && (!done || notice.createdAt > done.createdAt) ? notice.createdAt : null;

    if (!pendingSince) {
      await this.prisma.auditLog.create({
        data: {
          actorType: AuditActorType.SYSTEM,
          action: RETENTION_NOTICE_ACTION,
          entityType: 'Retention',
          entityId: 'retention',
          metadata: { ...counts, deletesAfterDays: RETENTION_NOTICE_DAYS },
        },
      });
      await this.push.notify(
        'حذف مجدول بعد ٧ أيام',
        `${counts.bookings} حجز، ${counts.messages} رسالة، ${counts.accounts} حساب عدّوا مدة الاحتفاظ. هيتحذفوا بعد ${RETENTION_NOTICE_DAYS} أيام.`,
        {
          type: 'retention-notice',
          bookings: String(counts.bookings),
          messages: String(counts.messages),
          accounts: String(counts.accounts),
        },
      );
      return { allowed: false, note: `notice sent ${counts.bookings}/${counts.messages}/${counts.accounts}` };
    }

    const waitMs = RETENTION_NOTICE_DAYS * 86_400_000 - (Date.now() - pendingSince.getTime());
    if (waitMs > 0) return { allowed: false, note: `waiting ${Math.ceil(waitMs / 86_400_000)}d` };
    return { allowed: true, note: '' };
  }

  /** What went, said once, where the owner will see it: the audit log and his phone. */
  private async reportDeleted([bookings, messages, accounts]: [
    RetentionRun | null,
    MessageRetentionRun | null,
    AccountRetentionRun | null,
  ]): Promise<void> {
    const deleted = {
      bookings: bookings?.deletedBookings ?? 0,
      attachments: bookings?.deletedAttachments ?? 0,
      messages: messages?.deletedMessages ?? 0,
      claims: messages?.deletedClaims ?? 0,
      accounts: accounts?.deletedAccounts ?? 0,
    };
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.SYSTEM,
        action: RETENTION_DELETED_ACTION,
        entityType: 'Retention',
        entityId: 'retention',
        metadata: { ...deleted, failedBookings: bookings?.failedBookings ?? 0 },
      },
    });
    await this.push.notify(
      'حذف الاحتفاظ تم',
      `${deleted.bookings} حجز و${deleted.attachments} ملف، ${deleted.messages} رسالة، ${deleted.accounts} حساب.`,
      {
        type: 'retention-deleted',
        bookings: String(deleted.bookings),
        attachments: String(deleted.attachments),
        messages: String(deleted.messages),
        claims: String(deleted.claims),
        accounts: String(deleted.accounts),
      },
    );
  }
}

/** The three rules' log lines, in one: whatever was counted or deleted, rule by rule. */
export function describeAll(runs: [RetentionRun | null, MessageRetentionRun | null, AccountRetentionRun | null]): string {
  const [bookings, messages, accounts] = runs;
  return [bookings && describe(bookings), messages && describeMessages(messages), accounts && describeAccounts(accounts)]
    .filter(Boolean)
    .join(' | ');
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

/** How long the owner has between the notice and the deletion it announces. */
export const RETENTION_NOTICE_DAYS = 7;
/** The audit row that starts that clock. */
export const RETENTION_NOTICE_ACTION = 'RETENTION_DELETION_NOTICE';
/** The audit row that closes it and starts the next wait. */
export const RETENTION_DELETED_ACTION = 'RETENTION_DELETION_DONE';
