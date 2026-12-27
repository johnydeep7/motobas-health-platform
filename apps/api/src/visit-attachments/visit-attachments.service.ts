import { BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturesService } from '../growth/features.service';
import { AuditActorType, type VisitAttachmentKind } from '../generated/prisma/client';
import {
  ATTACHMENT_KIND_AR,
  ATTACHMENT_MIME,
  MAX_ATTACHMENTS_PER_VISIT,
  MAX_ATTACHMENT_BYTES,
  SHARE_CONSENT,
  STORE_CONSENT,
  downloadName,
  sha256Of,
  sniffMime,
  stripImageMetadata,
  type AttachmentKindValue,
} from './attachments.defaults';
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
  uploadedByUserId: true,
  organization: { select: { id: true, name: true } },
} as const;

/**
 * «مرفقات الزيارة»: the prescription, the lab result and the scan a clinic files against a visit.
 *
 * Three rules hold the whole feature up, and every method below is one of them:
 *   1. The platform switch is checked first. With VISIT_ATTACHMENTS closed, no route here reads or writes a file.
 *   2. A file belongs to the clinic that uploaded it. Another clinic reads it only through a consent the patient gave
 *      on their own booking page, naming that clinic.
 *   3. The patient reads their own through the booking's reference and management code, the same pair the manage page
 *      already uses, and the bytes never travel as a URL anybody could forward.
 */
@Injectable()
export class VisitAttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
  ) {}

  /** Every route starts here: a closed switch is a 404, so a screen never offers a feature the server refuses. */
  private async open() {
    if (!(await this.features.isOn('VISIT_ATTACHMENTS')))
      throw new NotFoundException({ code: 'VISIT_ATTACHMENTS_OFF', message: 'مرفقات الزيارة مقفولة.' });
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
        patientPhoneSnapshot: true,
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
        branchId: true,
        confirmedStartAt: true,
        preferredStartAt: true,
        manageTokenHash: true,
        manageTokenExpiresAt: true,
        branchService: { select: { branch: { select: { organizationId: true, name: true } } } },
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

  private async activeStoreConsent(bookingId: string) {
    return this.prisma.visitAttachmentConsent.findFirst({
      where: { bookingId, purpose: 'STORE', revokedAt: null },
      select: { id: true, version: true, acceptedAt: true },
    });
  }

  /** What the clinic's screen draws for one visit: its own files, then the ones a patient shared with it. */
  async listForStaff(organizationId: string, branchId: string, bookingId: string) {
    await this.open();
    const booking = await this.staffBooking(organizationId, branchId, bookingId);
    const own = await this.prisma.visitAttachment.findMany({
      where: { bookingId, organizationId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: META,
    });
    // Files from another clinic's visit with the same patient, and only where the patient named this clinic. Nothing
    // is read from another clinic unless that consent row exists and is still standing.
    const shared = booking.patientPhoneSnapshot
      ? await this.prisma.visitAttachment.findMany({
          where: {
            deletedAt: null,
            organizationId: { not: organizationId },
            booking: {
              patientPhoneSnapshot: booking.patientPhoneSnapshot,
              attachmentConsents: { some: { purpose: 'SHARE', targetOrganizationId: organizationId, revokedAt: null } },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 30,
          select: { ...META, booking: { select: { publicReference: true, confirmedStartAt: true, preferredStartAt: true } } },
        })
      : [];
    const consent = await this.activeStoreConsent(bookingId);
    return {
      enabled: true,
      bookingId,
      storeConsent: consent ? { version: consent.version, acceptedAt: consent.acceptedAt } : null,
      consentText: { version: STORE_CONSENT.version, title: STORE_CONSENT.title, points: STORE_CONSENT.points, text: STORE_CONSENT.text },
      maxFiles: MAX_ATTACHMENTS_PER_VISIT,
      maxBytes: MAX_ATTACHMENT_BYTES,
      kinds: (Object.keys(ATTACHMENT_KIND_AR) as AttachmentKindValue[]).map((key) => ({ key, labelAr: ATTACHMENT_KIND_AR[key] })),
      items: own.map((row) => this.shape(row, 'OWN')),
      shared: shared.map((row) => ({
        ...this.shape(row, 'SHARED'),
        visitReference: row.booking.publicReference,
        visitAt: row.booking.confirmedStartAt ?? row.booking.preferredStartAt,
      })),
    };
  }

  private shape(row: Record<string, unknown> & { organization?: { name: string } }, scope: 'OWN' | 'SHARED') {
    return {
      id: row.id,
      kind: row.kind,
      kindAr: ATTACHMENT_KIND_AR[(row.kind as AttachmentKindValue) ?? 'OTHER'],
      titleAr: row.titleAr,
      fileName: row.fileName,
      mimeType: row.mimeType,
      byteSize: row.byteSize,
      createdAt: row.createdAt,
      uploadedByUserId: row.uploadedByUserId ?? null,
      clinicName: row.organization?.name ?? null,
      scope,
    };
  }

  /**
   * A clinic files one document against a visit. The bytes are checked by their own signature, capped, stripped of
   * their metadata, and only then stored; the type is what the bytes are, never what the browser claimed.
   */
  async upload(userId: string, organizationId: string, branchId: string, bookingId: string, dto: UploadVisitAttachmentDto) {
    await this.open();
    const booking = await this.staffBooking(organizationId, branchId, bookingId);
    if (!['CONFIRMED', 'CHECKED_IN', 'COMPLETED'].includes(booking.status))
      throw new ConflictException('مينفعش نرفع مرفقات على حجز ملغي أو لسه ما اتأكدش.');

    let buffer: Buffer;
    try {
      buffer = Buffer.from(dto.data, 'base64');
    } catch {
      throw new BadRequestException('الملف مش مقروء.');
    }
    if (buffer.length < 40) throw new BadRequestException('الملف فاضي.');
    if (buffer.length > MAX_ATTACHMENT_BYTES)
      throw new BadRequestException(`الملف أكبر من المسموح (${Math.round(MAX_ATTACHMENT_BYTES / 1_000_000)} ميجا).`);
    const sniffed = sniffMime(buffer);
    if (!sniffed || !ATTACHMENT_MIME.has(sniffed))
      throw new BadRequestException('المسموح صور (JPG/PNG/WebP) أو ملف PDF بس، والملف ده مش واحد منهم.');
    const bytes = stripImageMetadata(buffer, sniffed);

    const count = await this.prisma.visitAttachment.count({ where: { bookingId, deletedAt: null } });
    if (count >= MAX_ATTACHMENTS_PER_VISIT)
      throw new ConflictException(`الزيارة الواحدة بتاخد ${MAX_ATTACHMENTS_PER_VISIT} مرفقات كحد أقصى.`);

    // The patient's agreement to the files being kept. The desk records it when it hears it; the patient records it
    // themselves on their own page. Without one, nothing is stored.
    if (!(await this.activeStoreConsent(bookingId))) {
      if (!dto.patientConsented)
        throw new ConflictException({
          code: 'VISIT_ATTACHMENT_CONSENT_REQUIRED',
          message: 'لازم موافقة المريض على حفظ المرفقات الأول.',
          consentText: STORE_CONSENT,
        });
      await this.prisma.visitAttachmentConsent.create({
        data: {
          bookingId,
          purpose: 'STORE',
          version: STORE_CONSENT.version,
          textAr: STORE_CONSENT.text,
          textSha256: STORE_CONSENT.sha256,
          channel: 'STAFF_ATTESTED',
          attestedByUserId: userId,
        },
      });
    }

    const saved = await this.prisma.visitAttachment.create({
      data: {
        bookingId,
        organizationId,
        branchId,
        kind: (dto.kind ?? 'OTHER') as VisitAttachmentKind,
        titleAr: dto.titleAr?.trim() || null,
        fileName: dto.fileName.replace(/[\\/\n\r]/g, ' ').slice(0, 180),
        mimeType: sniffed,
        byteSize: bytes.length,
        sha256: sha256Of(bytes),
        data: new Uint8Array(bytes),
        uploadedByUserId: userId,
      },
      select: META,
    });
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
    return this.shape(saved, 'OWN');
  }

  /** A removed file keeps its row and loses its bytes: the record of who removed it outlives the file itself. */
  async remove(userId: string, organizationId: string, branchId: string, bookingId: string, attachmentId: string, reason?: string | null) {
    await this.open();
    await this.staffBooking(organizationId, branchId, bookingId);
    const found = await this.prisma.visitAttachment.findFirst({
      where: { id: attachmentId, bookingId, organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('المرفق مش موجود.');
    await this.prisma.visitAttachment.update({
      where: { id: found.id },
      data: {
        data: new Uint8Array(0),
        byteSize: 0,
        deletedAt: new Date(),
        deletedByUserId: userId,
        deleteReason: reason?.slice(0, 300) ?? null,
      },
    });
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

  /** The bytes, for a clinic that owns the file or was named by the patient. Never a public URL. */
  async fileForStaff(organizationId: string, branchId: string, bookingId: string, attachmentId: string) {
    await this.open();
    const booking = await this.staffBooking(organizationId, branchId, bookingId);
    const row = await this.prisma.visitAttachment.findFirst({
      where: {
        id: attachmentId,
        deletedAt: null,
        OR: [
          { bookingId, organizationId },
          {
            organizationId: { not: organizationId },
            booking: {
              patientPhoneSnapshot: booking.patientPhoneSnapshot,
              attachmentConsents: { some: { purpose: 'SHARE', targetOrganizationId: organizationId, revokedAt: null } },
            },
          },
        ],
      },
      select: { fileName: true, titleAr: true, mimeType: true, data: true },
    });
    if (!row) throw new NotFoundException('المرفق مش موجود.');
    return {
      fileName: downloadName(row.titleAr, row.fileName, row.mimeType),
      mimeType: row.mimeType,
      data: Buffer.from(row.data).toString('base64'),
    };
  }

  /** The patient's own view of their visit's files, plus who may see them and the words of both agreements. */
  async listForPatient(reference: string, token: string) {
    await this.open();
    const booking = await this.managed(reference, token);
    const [items, store, shares] = await Promise.all([
      this.prisma.visitAttachment.findMany({
        where: { bookingId: booking.id, deletedAt: null },
        orderBy: { createdAt: 'asc' },
        select: META,
      }),
      this.activeStoreConsent(booking.id),
      this.prisma.visitAttachmentConsent.findMany({
        where: { bookingId: booking.id, purpose: 'SHARE', revokedAt: null },
        select: { id: true, targetOrganizationId: true, acceptedAt: true, targetOrganization: { select: { name: true } } },
      }),
    ]);
    return {
      enabled: true,
      storeConsent: store ? { version: store.version, acceptedAt: store.acceptedAt } : null,
      storeText: { version: STORE_CONSENT.version, title: STORE_CONSENT.title, points: STORE_CONSENT.points, text: STORE_CONSENT.text },
      shareText: { version: SHARE_CONSENT.version, title: SHARE_CONSENT.title, points: SHARE_CONSENT.points, text: SHARE_CONSENT.text },
      shares: shares.map((s) => ({
        id: s.id,
        organizationId: s.targetOrganizationId,
        clinicName: s.targetOrganization?.name ?? '',
        acceptedAt: s.acceptedAt,
      })),
      items: items.map((row) => this.shape(row, 'OWN')),
    };
  }

  async fileForPatient(reference: string, token: string, attachmentId: string) {
    await this.open();
    const booking = await this.managed(reference, token);
    const row = await this.prisma.visitAttachment.findFirst({
      where: { id: attachmentId, bookingId: booking.id, deletedAt: null },
      select: { fileName: true, titleAr: true, mimeType: true, data: true },
    });
    if (!row) throw new NotFoundException('المرفق مش موجود.');
    return {
      fileName: downloadName(row.titleAr, row.fileName, row.mimeType),
      mimeType: row.mimeType,
      data: Buffer.from(row.data).toString('base64'),
    };
  }

  /** The patient agrees to their files being kept, on their own page. Recorded with the version, text and time. */
  async acceptStore(reference: string, token: string) {
    await this.open();
    const booking = await this.managed(reference, token);
    if (await this.activeStoreConsent(booking.id)) return { ok: true, already: true };
    await this.prisma.visitAttachmentConsent.create({
      data: {
        bookingId: booking.id,
        purpose: 'STORE',
        version: STORE_CONSENT.version,
        textAr: STORE_CONSENT.text,
        textSha256: STORE_CONSENT.sha256,
        channel: 'PATIENT_PAGE',
      },
    });
    return { ok: true, already: false };
  }

  /** The patient allows one named clinic to read this visit's files, or takes that back. */
  async decideShare(reference: string, token: string, organizationId: string | undefined, accept: boolean) {
    await this.open();
    const booking = await this.managed(reference, token);
    if (!organizationId) throw new BadRequestException('اختار العيادة الأول.');
    if (organizationId === booking.branchService.branch.organizationId)
      throw new BadRequestException('العيادة اللي رفعت المرفقات شايفاها بالفعل.');
    if (accept) {
      const clinic = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true } });
      if (!clinic) throw new NotFoundException('العيادة مش موجودة.');
      const already = await this.prisma.visitAttachmentConsent.findFirst({
        where: { bookingId: booking.id, purpose: 'SHARE', targetOrganizationId: organizationId, revokedAt: null },
        select: { id: true },
      });
      if (!already)
        await this.prisma.visitAttachmentConsent.create({
          data: {
            bookingId: booking.id,
            purpose: 'SHARE',
            targetOrganizationId: organizationId,
            version: SHARE_CONSENT.version,
            textAr: SHARE_CONSENT.text,
            textSha256: SHARE_CONSENT.sha256,
            channel: 'PATIENT_PAGE',
          },
        });
      return { ok: true, shared: true, clinicName: clinic.name };
    }
    const revoked = await this.prisma.visitAttachmentConsent.updateMany({
      where: { bookingId: booking.id, purpose: 'SHARE', targetOrganizationId: organizationId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true, shared: false, revoked: revoked.count };
  }

  /** The clinics a patient can name: verified places, by the name they know them by. Public facts, nothing about them. */
  async searchClinics(reference: string, token: string, q?: string) {
    await this.open();
    await this.managed(reference, token);
    const query = (q ?? '').trim();
    if (query.length < 2) return [];
    return this.prisma.organization.findMany({
      where: { verificationStatus: 'VERIFIED', name: { contains: query, mode: 'insensitive' } },
      orderBy: { name: 'asc' },
      take: 8,
      select: { id: true, name: true, type: true },
    });
  }
}
