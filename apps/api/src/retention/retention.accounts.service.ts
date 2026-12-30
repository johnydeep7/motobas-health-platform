import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { accountsCutoff, accountsPastRetention, revokedAccountsPastRetention, RETENTION_ACCOUNT_DAYS } from './retention.policy';

/** What one look at the accounts says, and what the owner reads before he decides anything. */
export interface AccountRetentionCounts {
  /** Staff accounts past the period: the rows this rule may delete. */
  accounts: number;
  /** The revoked memberships those accounts still carry, which go with them. */
  memberships: number;
  /**
   * Accounts past the period that are held back because the person is also a patient with an account of their own.
   * Deleting the login would cascade the patient account, and the file and visits are not this rule's to remove.
   */
  heldPatientAccounts: number;
  /**
   * Accounts past the period that are held back because they are a clinic's owner account. §11's clinic sentence has
   * no deactivation instant in this platform and no safe removal, so these are counted and left for a decision.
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
 * «حساب العيادة أو الموظف: طول ما الحساب شغال، وبيتشال بعد ٩٠ يوم من إيقافه» — the rule behind that sentence, for the
 * half of it that can be carried out without a decision.
 *
 * **A staff account.** Access ends when the clinic revokes the membership, and `organization_memberships.revoked_at` is
 * that instant. Ninety days later the login is gone: the account, its sessions, its refresh tokens, its device tokens
 * and its revoked memberships. What stays is everything the clinic recorded — a booking, a visit note, a consent row
 * that names the person who took it — because the schema holds those with `onDelete: SetNull` or no relation at all.
 * The one row written is an `audit_logs` entry saying an account was deleted, with no name, email or phone in it, which
 * is the same shape the self-service deletion already uses (`auth.service.ts`, `USER_ACCOUNT_DELETED`).
 *
 * **Two accounts that are not this rule's to delete**, counted instead of guessed at:
 *
 *   - an owner account, because it is a clinic's account and removing a facility would take its bookings, notes and
 *     attachments with it — the records §11 keeps for 24 months and a clinic may have to keep by law. The platform also
 *     has no column for "this facility was deactivated at", so there is no instant to count 90 days from.
 *   - an account that is also a patient's own account, because the login and the patient account are one row in the
 *     schema: deleting it would take the patient's file access with it, and the policy keeps the file until the patient
 *     removes it.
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
    const revoked = revokedAccountsPastRetention(cutoff);

    const [accounts, heldPatientAccounts, heldOwnerAccounts, memberships, oldest] = await Promise.all([
      this.prisma.user.count({ where: accountsPastRetention(cutoff) }),
      this.prisma.user.count({ where: { ...revoked, patientAccount: { isNot: null } } }),
      this.prisma.user.count({ where: { ...revoked, memberships: { some: { role: 'OWNER' } } } }),
      this.prisma.organizationMembership.count({ where: { status: 'REVOKED', revokedAt: { lt: cutoff }, user: revoked } }),
      this.prisma.organizationMembership.findFirst({
        where: { status: 'REVOKED', revokedAt: { lt: cutoff }, user: accountsPastRetention(cutoff) },
        orderBy: { revokedAt: 'asc' },
        select: { revokedAt: true },
      }),
    ]);

    return {
      accounts,
      memberships,
      heldPatientAccounts,
      heldOwnerAccounts,
      oldest: oldest?.revokedAt ? oldest.revokedAt.toISOString() : null,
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
          `(${counts.memberships} revoked memberships), oldest revocation ${counts.oldest ?? '-'}, ` +
          `${counts.heldPatientAccounts} held as patient accounts, ${counts.heldOwnerAccounts} held as clinic owner ` +
          `accounts, deletion off`,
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
        `${counts.heldOwnerAccounts} held as clinic owner accounts`,
    );
    return run;
  }
}
