import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { AuditActorType, BookingCodeStatus, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturesService } from '../growth/features.service';
import { normalizePhone } from '../booking/phone';
import {
  BOOKING_CODE_AR,
  BOOKING_CODE_LENGTH,
  BOOKING_CODE_MAX_ATTEMPTS_DEFAULT,
  BOOKING_CODE_MAX_ATTEMPTS_MAX,
  BOOKING_CODE_MAX_ATTEMPTS_MIN,
  BOOKING_CODE_MAX_PER_WINDOW,
  BOOKING_CODE_MESSAGE_DEFAULT,
  BOOKING_CODE_MESSAGE_MAX,
  BOOKING_CODE_PLACEHOLDERS,
  BOOKING_CODE_REASON_MAX,
  BOOKING_CODE_RESEND_GAP_MS,
  BOOKING_CODE_SETTINGS_ID,
  BOOKING_CODE_TTL_MINUTES_DEFAULT,
  BOOKING_CODE_TTL_MINUTES_MAX,
  BOOKING_CODE_TTL_MINUTES_MIN,
  BOOKING_CODE_WINDOW_MS,
  bookingCodeWhatsappUrl,
  buildBookingCodeSettings,
  messageTemplateProblem,
  renderBookingCodeMessage,
  type BookingCodeSettingsView,
} from './booking-codes.defaults';
import type { UpdateBookingCodeSettingsDto } from './booking-codes.dto';

/** The switch that opens the whole feature. Closed, nothing here writes or reads a code. */
export const BOOKING_CODE_FEATURE = 'BOOKING_WHATSAPP_CODE' as const;

/** What the patient's screen needs to show the code and the one button that sends it. */
export type IssuedCode = {
  code: string;
  expiresAt: string;
  expiresInSeconds: number;
  message: string;
  /** Null when neither the branch nor the panel has a number to receive it; the patient still sees the code. */
  whatsapp: { phone: string; url: string } | null;
};

/**
 * One code still waiting for the desk, as the owner's panel lists it. The digits are never here: only the hash is stored,
 * so the panel can say who is waiting and for how long, not what to type.
 */
export type AwaitingCodeView = {
  bookingId: string;
  reference: string;
  patientName: string;
  patientPhone: string;
  clinic: string;
  branch: string;
  service: string;
  when: string | null;
  expiresAt: string;
  expired: boolean;
  lockedOut: boolean;
  attemptsLeft: number;
  bookingStatus: string;
};

/** One booking's code as the desk reads it on the day screen. */
export type CodeStatusView = {
  required: true;
  status: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'EXPIRED';
  expiresAt: string;
  attemptsLeft: number;
};

const sha = (value: string) => createHash('sha256').update(value).digest('hex');

/**
 * The six digits. `randomInt` is the crypto-strong generator, and the value is padded so a code that starts with zero is
 * still six digits on the patient's screen and on the desk's.
 */
export const newBookingCode = () => String(randomInt(0, 10 ** BOOKING_CODE_LENGTH)).padStart(BOOKING_CODE_LENGTH, '0');

const arabicWhen = (at: Date | null): string => {
  if (!at) return 'غير محدد';
  try {
    return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(at);
  } catch {
    return at.toISOString();
  }
};

/**
 * «كود واتساب للحجز»: the code, its settings, and the desk's two answers on it.
 *
 * Three rules hold this file together.
 *
 * 1. Nothing is written while the owner's switch is closed, and nothing is read either — a booking made with the switch
 *    off is exactly the booking the site made before this feature existed.
 * 2. The digits are never stored. Only a per-row salted hash goes in the table, and the digits travel back exactly twice:
 *    in the answer that created the booking, and in the answer to a patient who asks for a new code from their own
 *    management link. A copy of the database cannot be turned into a list of live codes without a million guesses per
 *    row, and each row dies within minutes.
 * 3. The platform sends nothing. The message is the patient's own WhatsApp, opened on their own phone with the words
 *    already written, which is what keeps this free and what keeps the clinic reading it on the number it already uses.
 */
@Injectable()
export class BookingCodesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
  ) {}

  /** The values in force: the saved row, field by field over the shipped defaults. */
  async settings(): Promise<BookingCodeSettingsView> {
    const row = await this.prisma.bookingCodeSettings.findUnique({ where: { id: BOOKING_CODE_SETTINGS_ID } });
    return buildBookingCodeSettings(row);
  }

  /** True while the owner has the feature open. Every entry point asks this first. */
  async isOpen(): Promise<boolean> {
    return this.features.isOn(BOOKING_CODE_FEATURE);
  }

  /**
   * Issues the code for a booking that is being created, inside the booking's own transaction: a booking that exists
   * always has the code its answer carries, and a booking that rolls back leaves no code behind.
   */
  async issueInTransaction(
    tx: Prisma.TransactionClient,
    input: {
      bookingId: string;
      publicReference: string;
      patientName: string;
      clinic: string;
      branch: string;
      service: string;
      when: Date | null;
      branchPhone: string | null;
    },
    savedSettings?: BookingCodeSettingsView,
  ): Promise<IssuedCode> {
    const settings = savedSettings ?? (await this.settings());
    const code = newBookingCode();
    const salt = randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + settings.ttlMinutes * 60_000);
    const message = this.message(settings, { ...input, code });
    const phone = this.receivingPhone(settings, input.branchPhone);
    await tx.bookingCode.create({
      data: {
        bookingId: input.bookingId,
        codeHash: sha(`${salt}:${input.bookingId}:${code}`),
        salt,
        maxAttempts: settings.maxAttempts,
        expiresAt,
      },
    });
    await tx.bookingEvent.create({
      data: {
        bookingId: input.bookingId,
        eventType: 'BOOKING_CODE_ISSUED',
        metadata: { expiresAt: expiresAt.toISOString(), ttlMinutes: settings.ttlMinutes, to: phone ?? null },
      },
    });
    return {
      code,
      expiresAt: expiresAt.toISOString(),
      expiresInSeconds: settings.ttlMinutes * 60,
      message,
      whatsapp: phone ? { phone, url: bookingCodeWhatsappUrl(phone, message) } : null,
    };
  }

  /**
   * A replacement code for a booking that already exists, asked for from the patient's own management link. The old
   * code stops working the moment this one is written, and the same number cannot ask again within a minute or more than
   * four times in half an hour — the clinic's WhatsApp is a real phone, not a queue.
   */
  async reissue(bookingId: string): Promise<IssuedCode & { status: 'ISSUED' }> {
    if (!(await this.isOpen())) throw new ConflictException('خدمة كود الواتساب مقفولة دلوقتي.');
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        publicReference: true,
        patientNameSnapshot: true,
        status: true,
        confirmedStartAt: true,
        preferredStartAt: true,
        branchService: {
          select: {
            medicalService: { select: { nameAr: true } },
            branch: { select: { name: true, phone: true, organization: { select: { name: true } } } },
          },
        },
      },
    });
    if (!booking) throw new NotFoundException('الحجز مش موجود.');
    if (!['PENDING', 'CONFIRMED', 'CHECKED_IN'].includes(booking.status))
      throw new ConflictException('الحجز ده مش شغال، فمفيش كود يتعمل له.');
    const existing = await this.prisma.bookingCode.findUnique({ where: { bookingId }, select: { status: true } });
    if (existing?.status === 'VERIFIED') throw new ConflictException('الكود اتأكد خلاص، مش محتاج كود جديد.');
    if (existing?.status === 'REJECTED') throw new ConflictException('العيادة رفضت الحجز ده، تواصل معاها.');

    const since = new Date(Date.now() - BOOKING_CODE_WINDOW_MS);
    const recent = await this.prisma.bookingEvent.findMany({
      where: { booking: { id: bookingId }, eventType: 'BOOKING_CODE_ISSUED', createdAt: { gt: since } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (
      recent.length >= BOOKING_CODE_MAX_PER_WINDOW ||
      (recent[0] && Date.now() - recent[0].createdAt.getTime() < BOOKING_CODE_RESEND_GAP_MS)
    )
      throw new ConflictException('استنى شوية قبل ما تطلب كود جديد. الكود اللي معاك لسه صالح لو ما انتهاش.');

    const settings = await this.settings();
    const code = newBookingCode();
    const salt = randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + settings.ttlMinutes * 60_000);
    const when = booking.confirmedStartAt ?? booking.preferredStartAt;
    const message = this.message(settings, {
      publicReference: booking.publicReference,
      patientName: booking.patientNameSnapshot,
      clinic: booking.branchService.branch.organization.name,
      branch: booking.branchService.branch.name,
      service: booking.branchService.medicalService.nameAr,
      when,
      code,
    });
    const phone = this.receivingPhone(settings, booking.branchService.branch.phone);
    await this.prisma.$transaction(async (tx) => {
      await tx.bookingCode.upsert({
        where: { bookingId },
        create: { bookingId, codeHash: sha(`${salt}:${bookingId}:${code}`), salt, maxAttempts: settings.maxAttempts, expiresAt },
        // A replacement starts the count again: the desk's earlier typos belong to the code that is gone.
        update: {
          codeHash: sha(`${salt}:${bookingId}:${code}`),
          salt,
          attempts: 0,
          maxAttempts: settings.maxAttempts,
          expiresAt,
          status: BookingCodeStatus.PENDING,
          verifiedAt: null,
          verifiedByUserId: null,
        },
      });
      await tx.bookingEvent.create({
        data: {
          bookingId,
          eventType: 'BOOKING_CODE_ISSUED',
          metadata: { expiresAt: expiresAt.toISOString(), ttlMinutes: settings.ttlMinutes, to: phone ?? null, replaced: true },
        },
      });
    });
    return {
      status: 'ISSUED',
      code,
      expiresAt: expiresAt.toISOString(),
      expiresInSeconds: settings.ttlMinutes * 60,
      message,
      whatsapp: phone ? { phone, url: bookingCodeWhatsappUrl(phone, message) } : null,
    };
  }

  /**
   * The desk types the six digits the patient sent. The attempt is counted before it is compared, so two people pressing
   * at once cannot get more tries than the code allows, and the comparison itself is constant-time.
   */
  async verify(bookingId: string, code: string, actorUserId: string): Promise<{ already: boolean }> {
    const row = await this.prisma.bookingCode.findUnique({ where: { bookingId } });
    if (!row) throw new ConflictException('الحجز ده مش عليه كود.');
    if (row.status === 'VERIFIED') return { already: true };
    if (row.status === 'REJECTED') throw new ConflictException('الكود ده اترفض. اعمل كود جديد أو راجع الحجز.');
    if (row.expiresAt <= new Date()) {
      await this.prisma.bookingCode.updateMany({ where: { bookingId, status: 'PENDING' }, data: { status: 'EXPIRED' } });
      throw new ConflictException('انتهت مدة الكود. المريض يقدر يطلب كود جديد من صفحة حجزه.');
    }
    if (row.attempts >= row.maxAttempts) throw new ConflictException('الكود اتقفل بعد عدد المحاولات. المريض يطلب كود جديد.');
    const counted = await this.prisma.bookingCode.updateMany({
      where: { bookingId, status: 'PENDING', attempts: { lt: row.maxAttempts } },
      data: { attempts: { increment: 1 } },
    });
    if (counted.count !== 1) throw new ConflictException('الكود اتقفل بعد عدد المحاولات. المريض يطلب كود جديد.');
    const digits = code.replace(/\D/g, '');
    const candidate = Buffer.from(sha(`${row.salt}:${bookingId}:${digits}`), 'hex');
    const stored = Buffer.from(row.codeHash, 'hex');
    if (candidate.length !== stored.length || !timingSafeEqual(candidate, stored)) {
      const left = Math.max(0, row.maxAttempts - (row.attempts + 1));
      throw new BadRequestException({
        code: 'CODE_MISMATCH',
        message: left ? `الكود غلط. فاضل ${left} محاولة.` : 'الكود غلط، والكود اتقفل. المريض يطلب كود جديد.',
        attemptsLeft: left,
      });
    }
    const done = await this.prisma.bookingCode.updateMany({
      where: { bookingId, status: 'PENDING' },
      data: { status: 'VERIFIED', verifiedAt: new Date(), verifiedByUserId: actorUserId },
    });
    if (done.count !== 1) throw new ConflictException('الكود اتغير في نفس اللحظة. جرّب تاني بالكود الجديد.');
    return { already: false };
  }

  /** The desk says the message never arrived. The booking itself is cancelled by the caller, which owns that state. */
  async markRejected(bookingId: string, reason: string | null, actorUserId: string, tx?: Prisma.TransactionClient): Promise<void> {
    await (tx ?? this.prisma).bookingCode.updateMany({
      where: { bookingId, status: { in: ['PENDING', 'EXPIRED'] } },
      data: { status: 'REJECTED', rejectedAt: new Date(), rejectedByUserId: actorUserId, rejectionReason: reason?.slice(0, 300) ?? null },
    });
  }

  /**
   * The day screen's answer for a list of bookings: one read, and nothing at all when the switch is closed. A code past
   * its time reads as EXPIRED here without being written, so a screen can never show a live code that no longer works.
   */
  async statusFor(bookingIds: string[]): Promise<Map<string, CodeStatusView>> {
    const out = new Map<string, CodeStatusView>();
    if (!bookingIds.length) return out;
    const rows = await this.prisma.bookingCode.findMany({
      where: { bookingId: { in: bookingIds } },
      select: { bookingId: true, status: true, expiresAt: true, attempts: true, maxAttempts: true },
    });
    const now = Date.now();
    for (const row of rows) {
      const status = row.status === 'PENDING' && row.expiresAt.getTime() <= now ? 'EXPIRED' : row.status;
      out.set(row.bookingId, {
        required: true,
        status,
        expiresAt: row.expiresAt.toISOString(),
        attemptsLeft: Math.max(0, row.maxAttempts - row.attempts),
      });
    }
    return out;
  }

  /**
   * The codes still waiting for an answer, so the owner sees them in the panel without opening the day screen: who is
   * waiting, on which booking, and how long is left. A booking that is no longer live is left out, and so is a code older
   * than a day — those are history, and the day screen owns the day's work.
   */
  async awaiting(limit = 50): Promise<AwaitingCodeView[]> {
    const rows = await this.prisma.bookingCode.findMany({
      where: {
        status: { in: [BookingCodeStatus.PENDING, BookingCodeStatus.EXPIRED] },
        createdAt: { gt: new Date(Date.now() - 24 * 3600_000) },
        // A booking that is already confirmed is not waiting for anything: the patient was told «تم تأكيد الحجز», so
        // showing the clinic «كود مستني» about the same booking is two screens disagreeing. The booking's own status is
        // the one source: a code exists to confirm a request, and stops being awaited the moment it is confirmed.
        booking: { status: 'PENDING' },
      },
      orderBy: { expiresAt: 'asc' },
      take: limit,
      select: {
        expiresAt: true,
        status: true,
        attempts: true,
        maxAttempts: true,
        booking: {
          select: {
            id: true,
            publicReference: true,
            patientNameSnapshot: true,
            patientPhoneSnapshot: true,
            status: true,
            preferredStartAt: true,
            confirmedStartAt: true,
            branchService: {
              select: {
                medicalService: { select: { nameAr: true } },
                branch: { select: { name: true, organization: { select: { name: true } } } },
              },
            },
          },
        },
      },
    });
    const now = Date.now();
    return rows.map((row) => ({
      bookingId: row.booking.id,
      reference: row.booking.publicReference,
      patientName: row.booking.patientNameSnapshot,
      patientPhone: row.booking.patientPhoneSnapshot,
      clinic: row.booking.branchService.branch.organization.name,
      branch: row.booking.branchService.branch.name,
      service: row.booking.branchService.medicalService.nameAr,
      when: (row.booking.confirmedStartAt ?? row.booking.preferredStartAt)?.toISOString() ?? null,
      expiresAt: row.expiresAt.toISOString(),
      expired: row.status === BookingCodeStatus.EXPIRED || row.expiresAt.getTime() <= now,
      lockedOut: row.attempts >= row.maxAttempts,
      attemptsLeft: Math.max(0, row.maxAttempts - row.attempts),
      bookingStatus: row.booking.status,
    }));
  }

  /** The panel's copy: the values, the shipped defaults, the limits, the placeholders and the last day's counts. */
  async readForAdmin() {
    const [settings, saved, lastDay, pending, awaiting] = await Promise.all([
      this.settings(),
      this.prisma.bookingCodeSettings.findUnique({ where: { id: BOOKING_CODE_SETTINGS_ID } }),
      this.prisma.bookingCode.findMany({
        where: { createdAt: { gt: new Date(Date.now() - 24 * 3600_000) } },
        select: { status: true },
      }),
      this.prisma.bookingCode.count({ where: { status: 'PENDING', expiresAt: { gt: new Date() } } }),
      this.awaiting(),
    ]);
    const counts = { PENDING: 0, VERIFIED: 0, REJECTED: 0, EXPIRED: 0 } as Record<string, number>;
    for (const row of lastDay) counts[row.status] = (counts[row.status] ?? 0) + 1;
    return {
      isOpen: await this.isOpen(),
      ...settings,
      messageDefault: BOOKING_CODE_MESSAGE_DEFAULT,
      messageIsDefault: !saved?.messageTemplate?.trim(),
      ttlIsDefault: typeof saved?.ttlMinutes !== 'number',
      attemptsIsDefault: typeof saved?.maxAttempts !== 'number',
      placeholders: BOOKING_CODE_PLACEHOLDERS.map((key) => ({ key, labelAr: BOOKING_CODE_AR[key] })),
      limits: {
        ttlMinutesMin: BOOKING_CODE_TTL_MINUTES_MIN,
        ttlMinutesMax: BOOKING_CODE_TTL_MINUTES_MAX,
        attemptsMin: BOOKING_CODE_MAX_ATTEMPTS_MIN,
        attemptsMax: BOOKING_CODE_MAX_ATTEMPTS_MAX,
        messageMax: BOOKING_CODE_MESSAGE_MAX,
        reasonMax: BOOKING_CODE_REASON_MAX,
      },
      stats: { last24h: counts, pendingNow: pending },
      awaiting,
    };
  }

  /**
   * One save. Only what the panel sent is written, and every field that actually moved goes to the audit log with its
   * before and after, the way every other settings save in this panel does.
   */
  async update(adminId: string, dto: UpdateBookingCodeSettingsDto) {
    const before = await this.readForAdmin();
    const changes: Array<{ field: string; from: unknown; to: unknown }> = [];
    const data: Prisma.BookingCodeSettingsUpdateInput = {};
    const create: Prisma.BookingCodeSettingsCreateInput = { id: BOOKING_CODE_SETTINGS_ID };

    if (dto.messageTemplate !== undefined) {
      const template = dto.messageTemplate.trim();
      if (template) {
        const problem = messageTemplateProblem(template);
        if (problem) throw new BadRequestException(problem);
      }
      // An empty message puts the shipped words back instead of leaving the patient with a blank one.
      const next = template || null;
      if ((next ?? BOOKING_CODE_MESSAGE_DEFAULT) !== before.messageTemplate) {
        data.messageTemplate = next;
        create.messageTemplate = next;
        changes.push({ field: 'messageTemplate', from: before.messageTemplate, to: next ?? BOOKING_CODE_MESSAGE_DEFAULT });
      }
    }
    if (dto.ttlMinutes !== undefined) {
      // Null means «back to the shipped value», not «leave it alone»: the field was sent, and the value it asks for is
      // the default. Comparing against the default is what makes a save that clears a saved number a real change.
      const next = dto.ttlMinutes === null ? null : dto.ttlMinutes;
      const effective = next ?? BOOKING_CODE_TTL_MINUTES_DEFAULT;
      if (effective !== before.ttlMinutes) {
        data.ttlMinutes = next;
        create.ttlMinutes = next;
        changes.push({ field: 'ttlMinutes', from: before.ttlMinutes, to: effective });
      }
    }
    if (dto.maxAttempts !== undefined) {
      const next = dto.maxAttempts === null ? null : dto.maxAttempts;
      const effective = next ?? BOOKING_CODE_MAX_ATTEMPTS_DEFAULT;
      if (effective !== before.maxAttempts) {
        data.maxAttempts = next;
        create.maxAttempts = next;
        changes.push({ field: 'maxAttempts', from: before.maxAttempts, to: effective });
      }
    }
    if (dto.receivingPhone !== undefined) {
      const raw = dto.receivingPhone.trim();
      const next = raw ? normalizePhone(raw) : null;
      if ((next ?? null) !== before.receivingPhone) {
        data.receivingPhone = next;
        create.receivingPhone = next;
        changes.push({ field: 'receivingPhone', from: before.receivingPhone, to: next });
      }
    }
    if (!changes.length) return { ...(await this.readForAdmin()), changed: 0 };
    const reason = dto.reason?.trim() || null;
    await this.prisma.$transaction(async (tx) => {
      await tx.bookingCodeSettings.upsert({
        where: { id: BOOKING_CODE_SETTINGS_ID },
        create: { ...create, updatedBy: adminId },
        update: { ...data, updatedBy: adminId },
      });
      for (const change of changes) {
        await tx.auditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            action: 'BOOKING_CODE_SETTINGS_UPDATED',
            entityType: 'BookingCodeSettings',
            entityId: BOOKING_CODE_SETTINGS_ID,
            reason,
            metadata: {
              platformAdminId: adminId,
              field: change.field,
              from: change.from as Prisma.InputJsonValue,
              to: change.to as Prisma.InputJsonValue,
            },
          },
        });
      }
    });
    return { ...(await this.readForAdmin()), changed: changes.length };
  }

  /** The panel's own preview: the message a booking would carry right now, with example values in it. */
  preview(template?: string) {
    const settings = buildBookingCodeSettings({ messageTemplate: template ?? null });
    return renderBookingCodeMessage(settings.messageTemplate || BOOKING_CODE_MESSAGE_DEFAULT, {
      code: '482913',
      reference: 'MTB-9F2A7C4E10',
      clinic: 'عيادة د. منى حسن سعد',
      branch: 'الفرع الرئيسي',
      service: 'كشف أطفال',
      name: 'أحمد سعيد',
      when: arabicWhen(new Date(Date.now() + 86_400_000)),
      minutes: settings.ttlMinutes,
    });
  }

  /** The number that receives this booking's code: the panel's override, else the branch's own phone, else nothing. */
  private receivingPhone(settings: BookingCodeSettingsView, branchPhone: string | null | undefined): string | null {
    if (settings.receivingPhone) return settings.receivingPhone;
    const phone = (branchPhone ?? '').trim();
    if (!phone) return null;
    try {
      return normalizePhone(phone);
    } catch {
      return null;
    }
  }

  private message(
    settings: BookingCodeSettingsView,
    input: {
      publicReference: string;
      patientName: string;
      clinic: string;
      branch: string;
      service: string;
      when: Date | null;
      code: string;
    },
  ): string {
    return renderBookingCodeMessage(settings.messageTemplate, {
      code: input.code,
      reference: input.publicReference,
      clinic: input.clinic,
      branch: input.branch,
      service: input.service,
      name: input.patientName,
      when: arabicWhen(input.when),
      minutes: settings.ttlMinutes,
    });
  }
}
