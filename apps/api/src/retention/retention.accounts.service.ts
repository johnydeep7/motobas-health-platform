import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  accountsCutoff,
  accountsPastRetention,
  heldPatientAccountsPastRetention,
  RETENTION_ACCOUNT_DAYS,
  undatedOwnerAccounts,
} from './retention.policy';

/** What one look at the accounts says, and what the owner reads before he decides anything. */
export interface AccountRetentionCounts {
  /** Staff accounts past the period: the rows this rule may delete. */
  accounts: number;
  /** The ended memberships those accounts still carry, which go with them. */
  memberships: number;
  /**
   * Accounts past the period that are held back because the person is also a patient with an account of their own.
   * Deleting the login would cascade the patient account, and the file and visits are not this rule's to remove.
   */
  heldPatientAccounts: number;
  /**
   * Owner accounts whose facility is suspended but carries no `suspended_at`, so the ninety days have no instant to
   * start from. Counted and held rather than deleted on a guess; the column is stamped on every suspension, so this
   * should stay at zero.
   */
  heldOwnerAccounts: number;
  /** The oldest revocation among the accounts past the period, so the numbers have a date on them. */
  oldest: string | null;
}

export interface AccountRetentionRun extends AccountRetentionCounts {
  mode: 'dry-run' | 'delete';
  deletedAccounts: number;
  /** Accounts a pass tried and left alone: the person was given access again between the read and the delete. */
  failedAccounts: number;
  batches: number;
}

const positive = (value: string | undefined, fallback: number): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

/**
 * «حساب العيادة أو الموظف: طول ما الحساب شغال، وبيتشال بعد ٩٠ يوم من إيقافه» — the rule behind that sentence.
 *
 * **When the ninety days start.** Access ends in one of two ways, and the platform records the instant of each:
 *
 *   - a clinic revokes the membership: `organization_memberships.revoked_at`;
 *   - the platform suspends the facility: `organizations.suspended_at`, stamped by the admin panel on the suspension
 *     itself. A suspension closes the door for everybody working there, so their accounts are closed by the same rule.
 *
 * An account is past the period when it has at least one membership, every one of them ended before the cutoff, and its
 * newest end is older than ninety days. An account with one membership still running anywhere is not past any period.
 *
 * **What «بيتشال» means: the login, and nothing else.** The account, its sessions, its refresh tokens, its device tokens
 * and its memberships go. The facility does not: its row, its page, its directory listing and every booking, visit note
 * and attachment stay exactly as the suspension left them, and §11's 24-month sentence stays the only thing that
 * removes a booking. A doctor's profile keeps its page with no login behind it, and a booking consent that names the
 * person who took it keeps its row with `attested_by_user_id` set to null. The one row written is an `audit_logs`
 * entry, `USER_ACCOUNT_DELETED` with `deletedBy: 'RETENTION_90_DAYS'`, carrying no name, email or phone — the same
 * shape the staff member's own self-service deletion writes.
 *
 * **Two accounts that are not this rule's to delete**, counted instead of guessed at:
 *
 *   - an account that is also a patient's own account, because the login and the patient account are one row in the
 *     schema: deleting it would take the patient's file access with it, and the policy keeps the file until the patient
 *     removes it. Counted as `held-patient`, and the numbers say so on every pass.
 *   - an owner account whose facility is suspended with no `suspended_at`, so there is no instant to count from. Counted
 *     as `held-owner`; the column is stamped on every suspension, so this should stay at zero.
 *
 * The two modes are the same as the other rules: a dry run that counts, and a delete pass behind
 * `RETENTION_DELETE_ENABLED=true`, in batches.
 */
@Injectable()
export class RetentionAccountsService {
  private readonly logger = new Logger(RetentionAccountsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async count(now: Date = new Date()): Promise<AccountRetentionCounts> {
    const cutoff = accountsCutoff(now);
    const deletable = accountsPastRetention(cutoff);

    const [accounts, heldPatientAccounts, heldOwnerAccounts, memberships, oldestRevoked, oldestSuspended] = await Promise.all([
      this.prisma.user.count({ where: deletable }),
      this.prisma.user.count({ where: heldPatientAccountsPastRetention(cutoff) }),
      this.prisma.user.count({ where: undatedOwnerAccounts() }),
      this.prisma.organizationMembership.count({ where: { user: deletable } }),
      this.prisma.organizationMembership.findFirst({
        where: { status: 'REVOKED', revokedAt: { lt: cutoff }, user: deletable },
        orderBy: { revokedAt: 'asc' },
        select: { revokedAt: true },
      }),
      this.prisma.organization.findFirst({
        where: { verificationStatus: 'SUSPENDED', suspendedAt: { lt: cutoff }, memberships: { some: { user: deletable } } },
        orderBy: { suspendedAt: 'asc' },
        select: { suspendedAt: true },
      }),
    ]);

    const ends = [oldestRevoked?.revokedAt, oldestSuspended?.suspendedAt].filter((d): d is Date => !!d);

    return {
      accounts,
      memberships,
      heldPatientAccounts,
      heldOwnerAccounts,
      oldest: ends.length ? new Date(Math.min(...ends.map((d) => d.getTime()))).toISOString() : null,
    };
  }

  async run(options: { delete: boolean; now?: Date; batchSize?: number; maxBatches?: number }): Promise<AccountRetentionRun> {
    const now = options.now ?? new Date();
    const cutoff = accountsCutoff(now);
    const batchSize = options.batchSize ?? positive(process.env.RETENTION_BATCH_SIZE, 200);
    const maxBatches = options.maxBatches ?? positive(process.env.RETENTION_MAX_BATCHES, 20);
    const counts = await this.count(now);

    const run: AccountRetentionRun = {
      ...counts,
      mode: options.delete ? 'delete' : 'dry-run',
      deletedAccounts: 0,
      failedAccounts: 0,
      batches: 0,
    };

    if (!options.delete) {
      this.logger.log(
        `retention accounts dry run: ${counts.accounts} staff accounts past ${RETENTION_ACCOUNT_DAYS} days ` +
          `(${counts.memberships} ended memberships), oldest end ${counts.oldest ?? '-'}, ` +
          `${counts.heldPatientAccounts} held as patient accounts, ${counts.heldOwnerAccounts} held with no suspension ` +
          `date, deletion off`,
      );
      return run;
    }

    for (let batch = 0; batch < maxBatches; batch++) {
      const where = accountsPastRetention(cutoff);
      const rows = await this.prisma.user.findMany({
        where,
        select: { id: true, memberships: { select: { revokedAt: true } } },
        orderBy: { id: 'asc' },
        take: batchSize,
      });
      if (rows.length === 0) break;
      run.batches++;

      for (const row of rows) {
        const revokedDates = row.memberships.map((m) => m.revokedAt?.getTime() ?? 0);
        const lastRevokedAt = revokedDates.length ? new Date(Math.max(...revokedDates)).toISOString() : null;
        try {
          const outcome = await this.prisma.$transaction(
            async (tx) => {
              // The read above and this delete are two moments: a membership restored in between means the account is
              // working again, and deleting it would be deleting an account that is in use. The predicate is re-asked
              // inside the transaction, and the account is left alone if it no longer matches.
              const still = await tx.user.findFirst({ where: { id: row.id, ...where }, select: { id: true } });
              if (!still) return 'skipped' as const;
              // What outlives the account: one row saying it was deleted, with no name, email or phone in it. The same
              // shape the staff member's own deletion writes, so the clinic can still see why an account disappeared.
              await tx.auditLog.create({
                data: {
                  actorUserId: null,
                  actorType: 'SYSTEM',
                  action: 'USER_ACCOUNT_DELETED',
                  entityType: 'USER',
                  entityId: row.id,
                  reason: `حساب موظف مقفول بقاله ${RETENTION_ACCOUNT_DAYS} يوم`,
                  metadata: { deletedBy: 'RETENTION_90_DAYS', lastRevokedAt },
                },
              });
              await tx.user.delete({ where: { id: row.id } });
              return 'deleted' as const;
            },
            { timeout: 10000 },
          );
          if (outcome === 'deleted') run.deletedAccounts++;
          else run.failedAccounts++;
        } catch (error) {
          run.failedAccounts++;
          this.logger.warn(`retention: account ${row.id} was not deleted: ${(error as Error).message}`);
        }
      }
    }

    this.logger.log(
      `retention accounts delete pass: counted ${counts.accounts} accounts, deleted ${run.deletedAccounts} in ` +
        `${run.batches} batches, failed ${run.failedAccounts}, ${counts.heldPatientAccounts} held as patient accounts, ` +
        `${counts.heldOwnerAccounts} held with no suspension date`,
    );
    return run;
  }
}
