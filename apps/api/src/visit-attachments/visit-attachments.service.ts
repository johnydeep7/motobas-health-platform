import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturesService } from '../growth/features.service';
import { AuditActorType, type VisitAttachmentKind } from '../generated/prisma/client';
import {
  ATTACHMENT_KIND_AR,
  ATTACHMENT_KINDS,
  MAX_ATTACHMENTS_PER_VISIT,
  MAX_ATTACHMENT_BYTES,
  STORE_CONSENT,
  downloadName,
  sha256Of,
  sniffMime,
  stripImageMetadata,
  type AttachmentKindValue,
} from './attachments.defaults';
import { attachmentKey, attachmentStorage, removeObject, type AttachmentStorage } from './attachment-storage';
import type { UploadVisitAttachmentDto } from './visit-attachments.dto';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');

/** A file as the screens read it: what it is, who filed it, and never the bytes themselves. */
const META = {
  id: true,
  kind: true,
  titleAr: true,
  fileName: true,
  mimeType: true,
  byteSize: true,
  createdAt: true,
} as const;

/** A visit may take a file once it is a real appointment: confirmed, at the desk, or already seen. */
const FILEABLE_STATUSES = ['CONFIRMED', 'CHECKED_IN', 'COMPLETED'];

/**
 * «مرفقات الزيارة»: the prescription, the lab result and the scan a clinic files against a visit.
 *
 * Three rules hold the whole feature up, and every method below is one of them:
 *   1. Two switches are checked first: the platform's VISIT_ATTACHMENTS and the clinic's own `attachmentsEnabled`.
 *      With either closed, no route here reads or writes a file, and the answer is a 404 so no screen offers a feature
 *      the server refuses.
 *   2. A file belongs to the clinic that filed it. No other clinic reads it, whatever the patient's history with that
 *      clinic, and nothing in the platform reads it either.
 *   3. The patient reads their own through the booking's reference and management code — the same pair the manage page
 *      already asks for — and the bytes never travel as a URL anybody could forward.
 */
@Injectable()
export class VisitAttachmentsService {
  private readonly logger = new Logger(VisitAttachmentsService.name);

  /** Set only by a test that needs to watch a delete fail; every other run reads the provider from the environment. */
  private storageOverride: AttachmentStorage | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
  ) {}

  /** The provider every read and write goes through. */
  private storage(): AttachmentStorage | null {
    return this.storageOverride ?? attachmentStorage();
  }

  /** Test seam: hand the service a storage of its own, so the orphan path can be exercised without a bucket. */
  withStorage(storage: AttachmentStorage | null): this {
    this.storageOverride = storage;
    return this;
  }

  /** Every clinic route starts here: the platform switch, then the clinic's own. */
  private async openForClinic(organizationId: string) {
    if (!(await this.features.isOn('VISIT_ATTACHMENTS')))
      throw new NotFoundException({ code: 'VISIT_ATTACHMENTS_OFF', message: 'مرفقات الزيارة مقفولة.' });
    // Without a bucket there is nowhere to put a file, and the database is not an alternative: it holds the record.
    if (!this.storage()) throw new NotFoundException({ code: 'VISIT_ATTACHMENTS_STORAGE_MISSING', message: 'مرفقات الزيارة مقفولة.' });
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { attachmentsEnabled: true },
    });
    if (!organization?.attachmentsEnabled)
      throw new NotFoundException({
        code: 'VISIT_ATTACHMENTS_CLOSED_FOR_CLINIC',
        message: 'مرفقات الزيارة مش مفتوحة للمكان ده.',
      });
  }

  /** The booking, only if it is this clinic's own and this branch's. */
  private async staffBooking(organizationId: string, branchId: string, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        publicReference: true,
        status: true,
        branchId: true,
        branchService: { select: { branch: { select: { organizationId: true } } } },
      },
    });
    if (!booking || booking.branchId !== branchId || booking.branchService.branch.organizationId !== organizationId)
      throw new NotFoundException({ code: 'VISIT_ATTACHMENT_BOOKING_NOT_FOUND', message: 'الحجز مش موجود في المكان ده.' });
    return booking;
  }

  /** The booking, only if the caller holds its management code. The same check the manage page makes. */
  private async managed(reference: string, token: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { publicReference: reference },
      select: {
        id: true,
        publicReference: true,
        status: true,
        manageTokenHash: true,
        manageTokenExpiresAt: true,
        branchService: { select: { branch: { select: { organizationId: true } } } },
      },
    });
    if (!booking || booking.manageTokenExpiresAt <= new Date())
      throw new UnauthorizedException({
        code: 'BOOKING_MANAGE_CREDENTIALS_INVALID',
        message: 'Invalid or expired booking management credentials',
      });
    const candidate = Buffer.from(hash(token), 'hex');
    const stored = Buffer.from(booking.manageTokenHash, 'hex');
    if (candidate.length !== stored.length || !timingSafeEqual(candidate, stored))
      throw new UnauthorizedException({
        code: 'BOOKING_MANAGE_CREDENTIALS_INVALID',
        message: 'Invalid or expired booking management credentials',
      });
    return booking;
  }

  private activeConsent(bookingId: string) {
    return this.prisma.visitAttachmentConsent.findFirst({
      where: { bookingId, revokedAt: null },
      select: { id: true, version: true, channel: true, acceptedAt: true },
    });
  }

  private shape(row: {
    id: string;
    kind: string;
    titleAr: string | null;
    fileName: string;
    mimeType: string;
    byteSize: number;
    createdAt: Date;
  }) {
    return {
      id: row.id,
      kind: row.kind,
      kindAr: ATTACHMENT_KIND_AR[(row.kind as AttachmentKindValue) ?? 'OTHER'] ?? ATTACHMENT_KIND_AR.OTHER,
      titleAr: row.titleAr,
      fileName: row.fileName,
      mimeType: row.mimeType,
      byteSize: row.byteSize,
      createdAt: row.createdAt,
    };
  }

  /** The one place a file's bytes are fetched, and the only place that knows the bucket exists. */
  private async bytesOf(row: { fileName: string; titleAr: string | null; mimeType: string; storageKey: string }) {
    const bytes = await this.storage()?.get(row.storageKey);
    if (!bytes) throw new NotFoundException('المرفق مش موجود.');
    return {
      fileName: downloadName(row.titleAr, row.fileName, row.mimeType),
      mimeType: row.mimeType,
      data: bytes.toString('base64'),
    };
  }

  private consentFacts(consent: { version: string; channel: string; acceptedAt: Date } | null) {
    return consent ? { version: consent.version, channel: consent.channel, acceptedAt: consent.acceptedAt } : null;
  }

  /** What the clinic's screen draws for one visit: its own files and the agreement behind them. */
  async listForStaff(organizationId: string, branchId: string, bookingId: string) {
    await this.openForClinic(organizationId);
    const booking = await this.staffBooking(organizationId, branchId, bookingId);
    const [items, consent] = await Promise.all([
      this.prisma.visitAttachment.findMany({
        where: { bookingId, organizationId, deletedAt: null },
        orderBy: { createdAt: 'asc' },
        select: META,
      }),
      this.activeConsent(bookingId),
    ]);
    return {
      enabled: true,
      bookingId,
      visitStatus: booking.status,
      canFile: FILEABLE_STATUSES.includes(booking.status),
      consent: this.consentFacts(consent),
      consentText: STORE_CONSENT,
      maxFiles: MAX_ATTACHMENTS_PER_VISIT,
      maxBytes: MAX_ATTACHMENT_BYTES,
      kinds: ATTACHMENT_KINDS.map((key) => ({ key, labelAr: ATTACHMENT_KIND_AR[key] })),
      items: items.map((row) => this.shape(row)),
    };
  }

  /**
   * A clinic files one document against a visit. The bytes are checked by their own signature, capped, stripped of
   * their metadata and only then stored; the type recorded is what the bytes are, never what the browser claimed.
   */
  async upload(userId: string, organizationId: string, branchId: string, bookingId: string, dto: UploadVisitAttachmentDto) {
    await this.openForClinic(organizationId);
    const booking = await this.staffBooking(organizationId, branchId, bookingId);
    if (!FILEABLE_STATUSES.includes(booking.status)) throw new ConflictException('مينفعش نرفع مرفقات على حجز ملغي أو لسه ما اتأكدش.');

    const buffer = Buffer.from(dto.data, 'base64');
    if (buffer.length < 40) throw new BadRequestException('الملف فاضي أو مش مقروء.');
    if (buffer.length > MAX_ATTACHMENT_BYTES)
      throw new BadRequestException(`الملف أكبر من المسموح (${Math.round(MAX_ATTACHMENT_BYTES / 1_000_000)} ميجا).`);
    const sniffed = sniffMime(buffer);
    if (!sniffed) throw new BadRequestException('المسموح صور (JPG/PNG/WebP) أو ملف PDF بس، والملف ده مش واحد منهم.');
    const bytes = stripImageMetadata(buffer, sniffed);
    if (!bytes.length) throw new BadRequestException('الملف مش مقروء.');

    const count = await this.prisma.visitAttachment.count({ where: { bookingId, deletedAt: null } });
    if (count >= MAX_ATTACHMENTS_PER_VISIT)
      throw new ConflictException(`الزيارة الواحدة بتاخد ${MAX_ATTACHMENTS_PER_VISIT} مرفقات كحد أقصى.`);

    // The patient's agreement to the files being kept. The desk records it when it hears it; the patient records it
    // themselves on their own page. Without one of the two, nothing is stored.
    if (!(await this.activeConsent(bookingId))) {
      if (dto.patientConsented !== true)
        throw new ConflictException({
          code: 'VISIT_ATTACHMENT_CONSENT_REQUIRED',
          message: 'لازم موافقة المريض على حفظ المرفقات الأول.',
          consentText: STORE_CONSENT,
        });
      await this.prisma.visitAttachmentConsent.create({
        data: {
          bookingId,
          version: STORE_CONSENT.version,
          textAr: STORE_CONSENT.text,
          textSha256: STORE_CONSENT.sha256,
          channel: 'STAFF_ATTESTED',
          attestedByUserId: userId,
        },
      });
    }

    const storage = this.storage()!;
    const id = randomUUID();
    const key = attachmentKey(organizationId, bookingId, id);
    // The object goes first: a row that points at nothing would show a file nobody can open, while an object with no row
    // is invisible and is cleaned up by the delete path if the write below fails.
    await storage.put(key, bytes, sniffed);
    let saved;
    try {
      saved = await this.prisma.visitAttachment.create({
        data: {
          id,
          bookingId,
          organizationId,
          branchId,
          kind: (dto.kind ?? 'OTHER') as VisitAttachmentKind,
          titleAr: dto.titleAr?.trim() || null,
          fileName:
            dto.fileName
              .replace(/[\\/\n\r]/g, ' ')
              .trim()
              .slice(0, 180) || 'مرفق',
          mimeType: sniffed,
          byteSize: bytes.length,
          sha256: sha256Of(bytes),
          storageKey: key,
          uploadedByUserId: userId,
        },
        select: META,
      });
    } catch (error) {
      await storage.remove(key).catch(() => undefined);
      throw error;
    }
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.USER,
        actorUserId: userId,
        action: 'VISIT_ATTACHMENT_ADDED',
        entityType: 'VisitAttachment',
        entityId: saved.id,
        metadata: { bookingId, kind: saved.kind, mimeType: saved.mimeType, byteSize: saved.byteSize },
      },
    });
    return this.shape(saved);
  }

  /** A removed file keeps its row — who removed it, when and why — and loses its bytes. */
  async remove(userId: string, organizationId: string, branchId: string, bookingId: string, attachmentId: string, reason?: string | null) {
    await this.openForClinic(organizationId);
    await this.staffBooking(organizationId, branchId, bookingId);
    const found = await this.prisma.visitAttachment.findFirst({
      where: { id: attachmentId, bookingId, organizationId, deletedAt: null },
      select: { id: true, storageKey: true },
    });
    if (!found) throw new NotFoundException('المرفق مش موجود.');
    // The row is marked first, so the file is unreachable the moment this returns; the object is then removed from the
    // bucket. A bucket that refuses the delete leaves an unreachable object, never a readable file.
    await this.prisma.visitAttachment.update({
      where: { id: found.id },
      data: {
        byteSize: 0,
        deletedAt: new Date(),
        deletedByUserId: userId,
        deleteReason: reason?.slice(0, 300) ?? null,
      },
    });
    await this.dropObject(found.id, found.storageKey, 'VISIT_ATTACHMENT_DELETED');
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.USER,
        actorUserId: userId,
        action: 'VISIT_ATTACHMENT_DELETED',
        entityType: 'VisitAttachment',
        entityId: found.id,
        reason: reason?.slice(0, 500) ?? null,
        metadata: { bookingId },
      },
    });
    return { removed: true };
  }

  /** The bytes, for the clinic that filed the file. Never a public URL, and never another clinic. */
  async fileForStaff(organizationId: string, branchId: string, bookingId: string, attachmentId: string) {
    await this.openForClinic(organizationId);
    await this.staffBooking(organizationId, branchId, bookingId);
    const row = await this.prisma.visitAttachment.findFirst({
      where: { id: attachmentId, bookingId, organizationId, deletedAt: null },
      select: { fileName: true, titleAr: true, mimeType: true, storageKey: true },
    });
    if (!row) throw new NotFoundException('المرفق مش موجود.');
    return this.bytesOf(row);
  }

  /** The patient's own view of their visit's files, plus the words of the agreement they gave. */
  async listForPatient(reference: string, token: string) {
    const booking = await this.managed(reference, token);
    await this.openForClinic(booking.branchService.branch.organizationId);
    const [items, consent] = await Promise.all([
      this.prisma.visitAttachment.findMany({
        where: { bookingId: booking.id, deletedAt: null },
        orderBy: { createdAt: 'asc' },
        select: META,
      }),
      this.activeConsent(booking.id),
    ]);
    return {
      enabled: true,
      consent: this.consentFacts(consent),
      consentText: STORE_CONSENT,
      items: items.map((row) => this.shape(row)),
    };
  }

  async fileForPatient(reference: string, token: string, attachmentId: string) {
    const booking = await this.managed(reference, token);
    await this.openForClinic(booking.branchService.branch.organizationId);
    const row = await this.prisma.visitAttachment.findFirst({
      where: { id: attachmentId, bookingId: booking.id, deletedAt: null },
      select: { fileName: true, titleAr: true, mimeType: true, storageKey: true },
    });
    if (!row) throw new NotFoundException('المرفق مش موجود.');
    return this.bytesOf(row);
  }

  /** The patient agrees, on their own page, to their visit's files being kept. Recorded with version, text and time. */
  async acceptConsent(reference: string, token: string) {
    const booking = await this.managed(reference, token);
    await this.openForClinic(booking.branchService.branch.organizationId);
    if (await this.activeConsent(booking.id)) return { ok: true, already: true };
    await this.prisma.visitAttachmentConsent.create({
      data: {
        bookingId: booking.id,
        version: STORE_CONSENT.version,
        textAr: STORE_CONSENT.text,
        textSha256: STORE_CONSENT.sha256,
        channel: 'PATIENT_PAGE',
      },
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.SYSTEM,
        action: 'VISIT_ATTACHMENT_CONSENT_GIVEN',
        entityType: 'Booking',
        entityId: booking.id,
        metadata: { channel: 'PATIENT_PAGE', version: STORE_CONSENT.version },
      },
    });
    return { ok: true, already: false };
  }

  /**
   * Removes one object from the bucket, and records it on the file's own row when the bucket will not let it go.
   *
   * Two tries, then the row gets `orphanedAt` and `orphanedReason` and the audit log gets an
   * `VISIT_ATTACHMENT_OBJECT_ORPHANED` row naming the key. A patient withdrawing consent must never see an error
   * because a bucket refused a delete (their withdrawal stands either way), so this never throws: it reports, and the
   * orphan is one query away from being cleaned up.
   */
  private async dropObject(attachmentId: string, storageKey: string, reason: string) {
    const gone = await removeObject(this.storage(), storageKey);
    if (gone) return;
    this.logger.warn(`visit attachment object left behind: ${storageKey} (${reason})`);
    try {
      await this.prisma.visitAttachment.update({
        where: { id: attachmentId },
        data: { orphanedAt: new Date(), orphanedReason: reason },
      });
      await this.prisma.auditLog.create({
        data: {
          actorType: AuditActorType.SYSTEM,
          action: 'VISIT_ATTACHMENT_OBJECT_ORPHANED',
          entityType: 'VisitAttachment',
          entityId: attachmentId,
          reason,
          metadata: { storageKey },
        },
      });
    } catch (error) {
      // Even the record can fail; the warning above is the last line of defence and the request still succeeds.
      this.logger.warn(`visit attachment orphan could not be recorded: ${storageKey}: ${(error as Error).message}`);
    }
  }

  /**
   * The patient takes the agreement back. The consent row keeps its date and gains a revocation date, and every file
   * of the visit loses its bytes at the same moment: a withdrawal that left the files behind would not be a withdrawal.
   */
  async withdrawConsent(reference: string, token: string) {
    const booking = await this.managed(reference, token);
    await this.openForClinic(booking.branchService.branch.organizationId);
    const consent = await this.activeConsent(booking.id);
    if (!consent) return { ok: true, already: true, removed: 0 };
    const now = new Date();
    const live = await this.prisma.visitAttachment.findMany({
      where: { bookingId: booking.id, deletedAt: null },
      select: { id: true, storageKey: true },
    });
    const removed = await this.prisma.$transaction(async (tx) => {
      await tx.visitAttachmentConsent.update({ where: { id: consent.id }, data: { revokedAt: now } });
      const wiped = await tx.visitAttachment.updateMany({
        where: { bookingId: booking.id, deletedAt: null },
        data: { byteSize: 0, deletedAt: now, deleteReason: 'سحب المريض موافقته' },
      });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.SYSTEM,
          action: 'VISIT_ATTACHMENT_CONSENT_WITHDRAWN',
          entityType: 'Booking',
          entityId: booking.id,
          metadata: { removed: wiped.count },
        },
      });
      return wiped.count;
    });
    // The files themselves go too: a withdrawal that left the objects in the bucket would not be a withdrawal.
    for (const row of live) {
      await this.dropObject(row.id, row.storageKey, 'VISIT_ATTACHMENT_CONSENT_WITHDRAWN');
    }
    return { ok: true, already: false, removed };
  }
}
