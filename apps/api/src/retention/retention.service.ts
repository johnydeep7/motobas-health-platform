import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { attachmentStorage, removeObject, type AttachmentStorage } from '../visit-attachments/attachment-storage';
import { appointmentOf, olderThanCutoff, pastRetention, retentionCutoff, RETENTION_MONTHS } from './retention.policy';

/** What one look at the table says, and what the owner reads before he decides anything. */
export interface RetentionCounts {
  /** Bookings past the period that this job may delete. */
  bookings: number;
  /** Visit notes («نموذج الزيارة») filed against those bookings. */
  visitNotes: number;
  /** Attachment rows of those bookings, deleted ones included. */
  attachments: number;
  /** Of those, the files whose bytes are still in the bucket and go with the booking. */
  attachmentsWithBytes: number;
  /** The oldest and newest appointment among them, so the numbers have a date on them. */
  oldest: string | null;
  newest: string | null;
  /** Patient profiles that would be left with no booking at all. Counted, never deleted: the file is the patient's. */
  profilesLeftBehind: number;
  /** Bookings past the period that are kept because they carry money (a payment, a dental case, a physio plan). */
  keptForMoney: number;
  /** True when the table is bigger than one pass reads, so the counts are a floor rather than the whole truth. */
  truncated: boolean;
}

export interface RetentionRun extends RetentionCounts {
  mode: 'dry-run' | 'delete';
  deletedBookings: number;
  deletedAttachments: number;
  /** Bookings a pass tried and left alone: the bucket refused to let go of a file, or the row went away under it. */
  failedBookings: number;
  batches: number;
}

/** One count pass reads at most this many rows; past it the numbers say they are a floor. */
const MAX_LISTED = 5000;

const positive = (value: string | undefined, fallback: number): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

/**
 * «الاحتفاظ بالبيانات»: the job behind the retention sentence in the published privacy policy.
 *
 * It has one mode that always works and one that is switched off until somebody says otherwise:
 *
 *   - **Dry run (default).** Count what is past the period (bookings, visit notes, attachments, the oldest and the
 *     newest) and log it. Nothing is deleted, nothing is written, and the pass costs a handful of reads.
 *   - **Delete**, only when `RETENTION_DELETE_ENABLED=true`. The same count, then the rows in batches, each booking's
 *     files taken out of the bucket before its row goes, and a line in the log with the numbers.
 *
 * What it will not do, whatever the switch says: touch a booking with money on it (a payment of any status, a dental
 * case, a physiotherapy plan), delete a booking younger than the period, delete a booking whose stored files it could
 * not remove, or delete a patient profile. The profile is counted so the gap is visible rather than silent.
 */
@Injectable()
export class RetentionService {
  private readonly logger = new Logger(RetentionService.name);

  /** Set only by a test that needs to watch the bucket answer; every other run reads the provider from the environment. */
  private storageOverride: AttachmentStorage | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /** Test seam: hand the service a storage of its own, so a refused delete can be exercised without a bucket. */
  withStorage(storage: AttachmentStorage | null): this {
    this.storageOverride = storage;
    return this;
  }

  private storage(): AttachmentStorage | null {
    return this.storageOverride ?? attachmentStorage();
  }

  /**
   * The bookings that carry money and must outlive the period: a dental case or a physiotherapy plan names its booking
   * with a plain column and no foreign key, so this list is the only thing standing between a case with a price on it
   * and a cascade delete.
   */
  private async moneyBlockedIds(): Promise<string[]> {
    const [dental, physio] = await Promise.all([
      this.prisma.dentalCase.findMany({
        where: { bookingId: { not: null } },
        select: { bookingId: true },
        distinct: ['bookingId'],
      }),
      this.prisma.physioPlan.findMany({
        where: { bookingId: { not: null } },
        select: { bookingId: true },
        distinct: ['bookingId'],
      }),
    ]);
    const ids = new Set<string>();
    for (const row of [...dental, ...physio]) if (row.bookingId) ids.add(row.bookingId);
    return [...ids];
  }

  /** Everything the owner needs to decide, and the same numbers the delete mode starts from. */
  async count(now: Date = new Date()): Promise<RetentionCounts> {
    const cutoff = retentionCutoff(now);
    const blockedIds = await this.moneyBlockedIds();
    const where = pastRetention({ cutoff, blockedIds });

    const [agedTotal, eligibleTotal] = await Promise.all([
      // Everything past the period, money or not: the difference from `eligibleTotal` is what is being kept, and why.
      this.prisma.booking.count({ where: olderThanCutoff(cutoff) }),
      this.prisma.booking.count({ where }),
    ]);

    const rows = await this.prisma.booking.findMany({
      where,
      select: { id: true, patientProfileId: true, confirmedStartAt: true, preferredStartAt: true, createdAt: true },
      orderBy: [{ createdAt: 'asc' }],
      take: MAX_LISTED,
    });
    const ids = rows.map((row) => row.id);

    const appointments = rows.map((row) => appointmentOf(row).getTime()).filter((t) => Number.isFinite(t));
    const oldest = appointments.length ? new Date(Math.min(...appointments)).toISOString() : null;
    const newest = appointments.length ? new Date(Math.max(...appointments)).toISOString() : null;

    if (ids.length === 0) {
      return {
        bookings: eligibleTotal,
        visitNotes: 0,
        attachments: 0,
        attachmentsWithBytes: 0,
        oldest,
        newest,
        profilesLeftBehind: 0,
        keptForMoney: agedTotal - eligibleTotal,
        truncated: eligibleTotal > ids.length,
      };
    }

    const profileIds = [...new Set(rows.map((row) => row.patientProfileId).filter((id): id is string => !!id))];
    const [visitNotes, attachments, attachmentsWithBytes, profilesLeftBehind] = await Promise.all([
      this.prisma.visitNote.count({ where: { bookingId: { in: ids } } }),
      this.prisma.visitAttachment.count({ where: { bookingId: { in: ids } } }),
      this.prisma.visitAttachment.count({ where: { bookingId: { in: ids }, deletedAt: null } }),
      profileIds.length === 0
        ? Promise.resolve(0)
        : this.prisma.patientProfile.count({ where: { id: { in: profileIds }, bookings: { every: { id: { in: ids } } } } }),
    ]);

    return {
      bookings: eligibleTotal,
      visitNotes,
      attachments,
      attachmentsWithBytes,
      oldest,
      newest,
      profilesLeftBehind,
      keptForMoney: agedTotal - eligibleTotal,
      truncated: eligibleTotal > ids.length,
    };
  }

  /**
   * One pass: count, then delete what is past the period when `delete` is true.
   *
   * Batches are small on purpose. A single delete of a decade of bookings would hold locks on the clinic's busiest
   * tables while a patient is trying to book; twenty batches of two hundred end a large backlog over a few passes and
   * leave the site responsive in between. The loop stops early when a pass finds nothing left.
   */
  async run(options: { delete: boolean; now?: Date; batchSize?: number; maxBatches?: number }): Promise<RetentionRun> {
    const now = options.now ?? new Date();
    const cutoff = retentionCutoff(now);
    const batchSize = options.batchSize ?? positive(process.env.RETENTION_BATCH_SIZE, 200);
    const maxBatches = options.maxBatches ?? positive(process.env.RETENTION_MAX_BATCHES, 20);
    const counts = await this.count(now);

    const run: RetentionRun = {
      ...counts,
      mode: options.delete ? 'delete' : 'dry-run',
      deletedBookings: 0,
      deletedAttachments: 0,
      failedBookings: 0,
      batches: 0,
    };

    if (!options.delete) {
      this.logger.log(
        `retention dry run: ${counts.bookings} bookings past ${RETENTION_MONTHS} months (oldest ${counts.oldest ?? '-'}, ` +
          `newest ${counts.newest ?? '-'}), ${counts.visitNotes} visit notes, ${counts.attachments} attachments ` +
          `(${counts.attachmentsWithBytes} with files), ${counts.keptForMoney} kept for money, ` +
          `${counts.profilesLeftBehind} profiles would be left behind, deletion off`,
      );
      return run;
    }

    for (let batch = 0; batch < maxBatches; batch++) {
      const blockedIds = await this.moneyBlockedIds();
      const rows = await this.prisma.booking.findMany({
        where: pastRetention({ cutoff, blockedIds }),
        select: { id: true },
        orderBy: [{ createdAt: 'asc' }],
        take: batchSize,
      });
      if (rows.length === 0) break;
      run.batches++;

      for (const row of rows) {
        const files = await this.prisma.visitAttachment.findMany({
          where: { bookingId: row.id, deletedAt: null },
          select: { id: true, storageKey: true },
        });
        let filesGone = true;
        for (const file of files) {
          if (!(await removeObject(this.storage(), file.storageKey))) {
            filesGone = false;
            this.logger.warn(`retention: left booking ${row.id} alone, the bucket refused to delete ${file.storageKey}`);
            break;
          }
        }
        if (!filesGone) {
          run.failedBookings++;
          continue;
        }
        try {
          // The booking's notes, consents, events, attachments, codes and follow-up go with it: every one of them is a
          // cascade in the schema, which is why the delete is one statement and not a list of tables to keep in step.
          await this.prisma.booking.delete({ where: { id: row.id } });
          run.deletedBookings++;
          run.deletedAttachments += files.length;
        } catch (error) {
          run.failedBookings++;
          this.logger.warn(`retention: booking ${row.id} was not deleted: ${(error as Error).message}`);
        }
      }
    }

    this.logger.log(
      `retention delete pass: counted ${counts.bookings} bookings, deleted ${run.deletedBookings} bookings and ` +
        `${run.deletedAttachments} files in ${run.batches} batches, ${run.failedBookings} left alone, ` +
        `${counts.keptForMoney} kept for money, ${counts.profilesLeftBehind} profiles left behind`,
    );
    return run;
  }
}
