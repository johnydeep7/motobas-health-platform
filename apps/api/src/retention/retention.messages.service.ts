import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { claimsPastRetention, messagesCutoff, messagesPastRetention, RETENTION_MESSAGE_MONTHS } from './retention.policy';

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
   * Messages nobody has replied to. They are aged from the moment they arrived instead of from a reply, and this count
   * is beside the total on purpose: it says how much of the work is mail nobody ever answered.
   */
  unanswered: number;
  /** Claim requests still waiting for a decision: aged from arrival the same way, and counted for the same reason. */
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
 * Two tables, one rule: a message from /contact or /partner, and a «طلب استلام» from a place asking for its page. Each
 * is aged from the reply when there is one, and from the moment it arrived when there is not:
 *
 *   - a message from its `answered_at`, else from `created_at`;
 *   - a claim request from its `decided_at`, else from `created_at`.
 *
 * The owner decided the second half on 30 December: «من آخر رد» is a ceiling, not a promise to hold an unanswered
 * message for ever, so a row nobody replied to still goes after the period. This is the stricter reading of the
 * published sentence, never the looser one, and the count of such rows stays visible in the numbers beside the total.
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
    const messagesWhere = messagesPastRetention(cutoff);
    const claimsWhere = claimsPastRetention(cutoff);

    const [byKind, claims, unanswered, undecidedClaims, oldestMessage, oldestClaim] = await Promise.all([
      this.prisma.inboundMessage.groupBy({ by: ['kind'], where: messagesWhere, _count: { _all: true } }),
      this.prisma.directoryClaim.count({ where: claimsWhere }),
      this.prisma.inboundMessage.count({ where: { answeredAt: null } }),
      this.prisma.directoryClaim.count({ where: { decidedAt: null } }),
      this.prisma.inboundMessage.findFirst({
        where: messagesWhere,
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      }),
      this.prisma.directoryClaim.findFirst({ where: claimsWhere, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
    ]);

    const contact = byKind.find((row) => row.kind === 'CONTACT')?._count._all ?? 0;
    const partner = byKind.find((row) => row.kind === 'PARTNER')?._count._all ?? 0;
    const dates = [oldestMessage?.createdAt, oldestClaim?.createdAt].filter((d): d is Date => !!d);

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
          `undecided claims (aged from arrival), deletion off`,
      );
      return run;
    }

    for (let batch = 0; batch < maxBatches; batch++) {
      const messagesWhere = messagesPastRetention(cutoff);
      const claimsWhere = claimsPastRetention(cutoff);
      const [messageIds, claimIds] = await Promise.all([
        this.prisma.inboundMessage
          .findMany({ where: messagesWhere, select: { id: true }, orderBy: { createdAt: 'asc' }, take: batchSize })
          .then((rows) => rows.map((row) => row.id)),
        this.prisma.directoryClaim
          .findMany({ where: claimsWhere, select: { id: true }, orderBy: { createdAt: 'asc' }, take: batchSize })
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
        `${counts.unanswered} unanswered messages and ${counts.undecidedClaims} undecided claims aged from arrival`,
    );
    return run;
  }
}
