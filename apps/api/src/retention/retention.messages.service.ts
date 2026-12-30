import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { decidedClaimsPastRetention, messagesCutoff, repliedMessagesPastRetention, RETENTION_MESSAGE_MONTHS } from './retention.policy';

/** What one look at the two tables says, and what the owner reads before he decides anything. */
export interface MessageRetentionCounts {
  /** Contact and partner messages past the period: the rows this rule may delete. */
  messages: number;
  /** Of those, by the form they came from. */
  contact: number;
  partner: number;
  /** «طلبات الاستلام» past the period: the claim requests this rule may delete. */
  claims: number;
  /**
   * Messages nobody has replied to yet. The policy counts from «آخر رد عليها», so these have no instant to count from
   * and are never deleted here. Counted on purpose: the gap belongs in the numbers, not in a guess.
   */
  unanswered: number;
  /** Claim requests still waiting for a decision: the same gap, on the other table. */
  undecidedClaims: number;
  /** The oldest reply among the rows past the period, so the numbers have a date on them. */
  oldest: string | null;
}

export interface MessageRetentionRun extends MessageRetentionCounts {
  mode: 'dry-run' | 'delete';
  deletedMessages: number;
  deletedClaims: number;
  batches: number;
}

const positive = (value: string | undefined, fallback: number): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

/**
 * «رسائل التواصل والشراكة وطلبات الاستلام: ١٢ شهر من آخر رد عليها، وبعدها بتتمسح» — the rule behind that sentence.
 *
 * Two tables, one rule: a message from /contact or /partner, and a «طلب استلام» from a place asking for its page. Both
 * are rows a person sent to the platform, and both are aged from the reply that closed them:
 *
 *   - a message from its `answeredAt`, the moment he marked it ANSWERED;
 *   - a claim request from its `decidedAt`, the moment it was approved or rejected.
 *
 * A row with no reply is not deleted, whatever its age. That is the literal reading of the sentence, and it is also the
 * safe one: nothing this rule cannot date is thrown away. The counts say how many such rows exist so the owner can see
 * the gap, and a later change to the policy (or to this rule) is a decision with a number in front of it.
 *
 * The same two modes as the booking rule: a dry run that only counts, and a delete pass that needs
 * `RETENTION_DELETE_ENABLED=true`, in batches, so a backlog of years does not hold a lock while somebody is trying to
 * send a message.
 */
@Injectable()
export class RetentionMessagesService {
  private readonly logger = new Logger(RetentionMessagesService.name);

  constructor(private readonly prisma: PrismaService) {}

  async count(now: Date = new Date()): Promise<MessageRetentionCounts> {
    const cutoff = messagesCutoff(now);
    const messagesWhere = repliedMessagesPastRetention(cutoff);
    const claimsWhere = decidedClaimsPastRetention(cutoff);

    const [byKind, claims, unanswered, undecidedClaims, oldestMessage, oldestClaim] = await Promise.all([
      this.prisma.inboundMessage.groupBy({ by: ['kind'], where: messagesWhere, _count: { _all: true } }),
      this.prisma.directoryClaim.count({ where: claimsWhere }),
      this.prisma.inboundMessage.count({ where: { answeredAt: null } }),
      this.prisma.directoryClaim.count({ where: { decidedAt: null } }),
      this.prisma.inboundMessage.findFirst({
        where: messagesWhere,
        orderBy: { answeredAt: 'asc' },
        select: { answeredAt: true },
      }),
      this.prisma.directoryClaim.findFirst({ where: claimsWhere, orderBy: { decidedAt: 'asc' }, select: { decidedAt: true } }),
    ]);

    const contact = byKind.find((row) => row.kind === 'CONTACT')?._count._all ?? 0;
    const partner = byKind.find((row) => row.kind === 'PARTNER')?._count._all ?? 0;
    const dates = [oldestMessage?.answeredAt, oldestClaim?.decidedAt].filter((d): d is Date => !!d);

    return {
      messages: contact + partner,
      contact,
      partner,
      claims,
      unanswered,
      undecidedClaims,
      oldest: dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))).toISOString() : null,
    };
  }

  async run(options: { delete: boolean; now?: Date; batchSize?: number; maxBatches?: number }): Promise<MessageRetentionRun> {
    const now = options.now ?? new Date();
    const cutoff = messagesCutoff(now);
    const batchSize = options.batchSize ?? positive(process.env.RETENTION_BATCH_SIZE, 200);
    const maxBatches = options.maxBatches ?? positive(process.env.RETENTION_MAX_BATCHES, 20);
    const counts = await this.count(now);

    const run: MessageRetentionRun = {
      ...counts,
      mode: options.delete ? 'delete' : 'dry-run',
      deletedMessages: 0,
      deletedClaims: 0,
      batches: 0,
    };

    if (!options.delete) {
      this.logger.log(
        `retention messages dry run: ${counts.messages} messages past ${RETENTION_MESSAGE_MONTHS} months ` +
          `(contact ${counts.contact}, partner ${counts.partner}), ${counts.claims} claim requests, ` +
          `oldest ${counts.oldest ?? '-'}, ${counts.unanswered} unanswered messages and ${counts.undecidedClaims} ` +
          `undecided claims kept (no reply to count from), deletion off`,
      );
      return run;
    }

    for (let batch = 0; batch < maxBatches; batch++) {
      const messagesWhere = repliedMessagesPastRetention(cutoff);
      const claimsWhere = decidedClaimsPastRetention(cutoff);
      const [messageIds, claimIds] = await Promise.all([
        this.prisma.inboundMessage
          .findMany({ where: messagesWhere, select: { id: true }, orderBy: { answeredAt: 'asc' }, take: batchSize })
          .then((rows) => rows.map((row) => row.id)),
        this.prisma.directoryClaim
          .findMany({ where: claimsWhere, select: { id: true }, orderBy: { decidedAt: 'asc' }, take: batchSize })
          .then((rows) => rows.map((row) => row.id)),
      ]);
      if (messageIds.length === 0 && claimIds.length === 0) break;
      run.batches++;
      if (messageIds.length > 0) {
        const deleted = await this.prisma.inboundMessage.deleteMany({ where: { id: { in: messageIds } } });
        run.deletedMessages += deleted.count;
      }
      if (claimIds.length > 0) {
        const deleted = await this.prisma.directoryClaim.deleteMany({ where: { id: { in: claimIds } } });
        run.deletedClaims += deleted.count;
      }
    }

    this.logger.log(
      `retention messages delete pass: counted ${counts.messages} messages and ${counts.claims} claims, deleted ` +
        `${run.deletedMessages} messages and ${run.deletedClaims} claims in ${run.batches} batches, ` +
        `${counts.unanswered} unanswered messages and ${counts.undecidedClaims} undecided claims left alone`,
    );
    return run;
  }
}
