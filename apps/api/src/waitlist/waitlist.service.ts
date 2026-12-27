import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { AuditActorType, BookingMode, BookingStatus, Prisma } from '../generated/prisma/client';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformRulesService } from '../platform-rules/platform-rules.service';
import { PatientPushService } from '../patient-push/patient-push.service';
import { OutboxDispatcher } from '../messaging/outbox.dispatcher';
import { BOOKING_CONSENT_SHA256, BOOKING_CONSENT_TEXT, BOOKING_CONSENT_VERSION } from '../booking/booking-consent';
import { assertBookingConsent, computeManageTokenExpiry, computePendingExpiry } from '../booking/booking.service';
import { normalizePhone } from '../booking/phone';
import { offerNextForSlot, type CreatedOffer } from './waitlist-offers';
import {
  NOTIFY_COUNT_MAX,
  NOTIFY_COUNT_MIN,
  PUSH_BODY_MAX,
  PUSH_TITLE_MAX,
  WAITLIST_DEFAULTS,
  WAITLIST_SETTINGS_ID,
  effectiveWaitlistSettings,
  readWaitlistSettings,
} from './waitlist.settings';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const newToken = () => randomBytes(24).toString('base64url');
/** How long a patient's own link keeps working: long enough for a whole day's wait, short enough to stop being a key. */
const ENTRY_TOKEN_DAYS = 60;

const sameSecret = (candidate: string, stored: string | null): boolean => {
  if (!stored) return false;
  const a = Buffer.from(hash(candidate), 'hex');
  const b = Buffer.from(stored, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
};

/** One line in a list the clinic or the panel reads. */
export type WaitlistRow = {
  id: string;
  dayKey: string;
  patientName: string;
  patientPhone: string;
  status: string;
  position: number | null;
  createdAt: Date;
  offeredAt: Date | null;
  offer: { id: string; expiresAt: Date; startsAt: Date } | null;
  doctorName: string | null;
  serviceName: string;
  branchName: string;
  clinicName: string;
};

/**
 * «قايمة الانتظار»: a patient asks for the nearest time, and the time that frees up comes to them.
 *
 * The old shape handed the freed slot to the front of the line silently: a pending request the clinic then called about.
 * This one tells the patient themselves, on the browser they already have, and keeps the time for a short window while
 * they answer. The offer is a row with its own secret link, so a patient who never enabled notifications still has a way
 * in, and the clinic still sees who was offered what and can take it for them on the phone.
 *
 * Everything here is free: the notification rides the same Web Push channel the evening-before and one-hour reminders
 * already use, which costs nothing per message and needs no provider.
 */
@Injectable()
export class WaitlistService {
  private readonly logger = new Logger('Waitlist');

  constructor(
    private readonly prisma: PrismaService,
    private readonly rules: PlatformRulesService,
    private readonly push: PatientPushService,
    private readonly outbox: OutboxDispatcher,
  ) {}

  /** The switch, the numbers and the words in force, with the offer window read from «قواعد المنصة». */
  async settings() {
    const [values, rules] = await Promise.all([readWaitlistSettings(this.prisma), this.rules.get()]);
    return { ...values, offerMinutes: rules.waitlistHoldMinutes };
  }

  /** The panel's copy: what is in force, what ships with the code, and the limits a save is checked against. */
  async readForAdmin() {
    const row = await this.prisma.waitlistSettings.findUnique({ where: { id: WAITLIST_SETTINGS_ID } });
    const values = effectiveWaitlistSettings(row);
    const rules = await this.rules.get();
    return {
      ...values,
      offerMinutes: rules.waitlistHoldMinutes,
      defaults: { ...WAITLIST_DEFAULTS, offerMinutes: 15 },
      limits: {
        notifyCountMin: NOTIFY_COUNT_MIN,
        notifyCountMax: NOTIFY_COUNT_MAX,
        titleMax: PUSH_TITLE_MAX,
        bodyMax: PUSH_BODY_MAX,
        offerMinutesMin: 5,
        offerMinutesMax: 120,
      },
      updatedAt: row?.updatedAt ?? null,
    };
  }

  /**
   * One save from the panel. The window is written into «قواعد المنصة», where the number lives, and the rest into this
   * feature's own row; every field that actually moved goes to the audit log with its before and after.
   */
  async updateSettings(
    adminId: string,
    dto: {
      enabled?: boolean;
      notifyCount?: number | null;
      pushTitleAr?: string | null;
      pushBodyAr?: string | null;
      offerMinutes?: number | null;
      reason?: string;
    },
  ) {
    const before = await this.readForAdmin();
    const data: Prisma.WaitlistSettingsUpdateInput = {};
    const changes: Array<{ field: string; from: unknown; to: unknown }> = [];
    const text = (value: string | null | undefined) => (typeof value === 'string' && value.trim() ? value.trim() : null);
    if (dto.enabled !== undefined && dto.enabled !== before.enabled) {
      data.enabled = dto.enabled;
      changes.push({ field: 'enabled', from: before.enabled, to: dto.enabled });
    }
    if (dto.notifyCount !== undefined) {
      const count = dto.notifyCount === null ? WAITLIST_DEFAULTS.notifyCount : dto.notifyCount;
      if (count < NOTIFY_COUNT_MIN || count > NOTIFY_COUNT_MAX)
        throw new BadRequestException({
          code: 'WAITLIST_NOTIFY_COUNT',
          message: `عدد اللي يوصلهم الإشعار لازم يكون بين ${NOTIFY_COUNT_MIN} و${NOTIFY_COUNT_MAX}.`,
        });
      if (count !== before.notifyCount) {
        data.notifyCount = dto.notifyCount;
        changes.push({ field: 'notifyCount', from: before.notifyCount, to: count });
      }
    }
    if (dto.pushTitleAr !== undefined) {
      const value = text(dto.pushTitleAr);
      if ((value ?? '').length > PUSH_TITLE_MAX)
        throw new BadRequestException({ code: 'WAITLIST_TITLE_TOO_LONG', message: `عنوان الإشعار أطول من ${PUSH_TITLE_MAX} حرف.` });
      if (value !== before.pushTitleAr) {
        data.pushTitleAr = value;
        changes.push({ field: 'pushTitleAr', from: before.pushTitleAr, to: value ?? WAITLIST_DEFAULTS.pushTitleAr });
      }
    }
    if (dto.pushBodyAr !== undefined) {
      const value = text(dto.pushBodyAr);
      if ((value ?? '').length > PUSH_BODY_MAX)
        throw new BadRequestException({ code: 'WAITLIST_BODY_TOO_LONG', message: `نص الإشعار أطول من ${PUSH_BODY_MAX} حرف.` });
      if (value !== before.pushBodyAr) {
        data.pushBodyAr = value;
        changes.push({ field: 'pushBodyAr', from: before.pushBodyAr, to: value ?? WAITLIST_DEFAULTS.pushBodyAr });
      }
    }
    if (dto.offerMinutes !== undefined) {
      const minutes = dto.offerMinutes === null ? before.defaults.offerMinutes : dto.offerMinutes;
      if (minutes < 5 || minutes > 120)
        throw new BadRequestException({ code: 'WAITLIST_WINDOW_RANGE', message: 'مدة تثبيت الموعد لازم تكون بين 5 و120 دقيقة.' });
      if (minutes !== before.offerMinutes) {
        await this.prisma.platformRule.upsert({
          where: { id: 'rules' },
          update: { waitlistHoldMinutes: minutes, updatedBy: adminId },
          create: { id: 'rules', waitlistHoldMinutes: minutes, updatedBy: adminId },
        });
        await this.prisma.auditLog.create({
          data: {
            action: 'WAITLIST_WINDOW_UPDATED',
            entityType: 'PLATFORM_RULES',
            entityId: 'rules',
            actorType: AuditActorType.ADMIN,
            // A platform admin is not a User row, so the id goes in the metadata: actorUserId is a foreign key to users.
            metadata: {
              platformAdminId: adminId,
              field: 'waitlistHoldMinutes',
              from: before.offerMinutes,
              to: minutes,
              reason: dto.reason ?? null,
            },
          },
        });
        changes.push({ field: 'waitlistHoldMinutes', from: before.offerMinutes, to: minutes });
      }
    }
    if (Object.keys(data).length) {
      await this.prisma.waitlistSettings.upsert({
        where: { id: WAITLIST_SETTINGS_ID },
        update: { ...data, updatedBy: adminId },
        create: { id: WAITLIST_SETTINGS_ID, ...data, updatedBy: adminId } as Prisma.WaitlistSettingsCreateInput,
      });
    }
    for (const change of changes) {
      if (change.field === 'waitlistHoldMinutes') continue; // the rules service already logged it
      await this.prisma.auditLog.create({
        data: {
          action: 'WAITLIST_SETTINGS_UPDATED',
          entityType: 'WAITLIST_SETTINGS',
          entityId: WAITLIST_SETTINGS_ID,
          actorType: AuditActorType.ADMIN,
          metadata: { ...change, platformAdminId: adminId, reason: dto.reason ?? null } as Prisma.InputJsonValue,
        },
      });
    }
    return this.readForAdmin();
  }

  /**
   * «عايز أقرب ميعاد»: a name and a phone for a day that is full, and a secret of their own.
   *
   * No account, exactly like booking: the secret is what opens their page later, and it is the only thing the browser
   * needs to ask for a notification. The patient can name a doctor; left empty, they take a time with anyone.
   */
  async join(input: {
    branchServiceId: string;
    dayKey: string;
    patientName: string;
    patientPhone: string;
    doctorId?: string | null;
    consentAccepted?: boolean;
    consentVersion?: string;
  }) {
    const settings = await this.settings();
    if (!settings.enabled)
      throw new ConflictException({
        code: 'WAITLIST_CLOSED',
        message: 'قايمة الانتظار مقفولة حاليًا. جرّب تحجز في يوم تاني أو اتصل بالعيادة.',
      });
    assertBookingConsent(input.consentAccepted, input.consentVersion);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dayKey ?? ''))
      throw new BadRequestException({ code: 'BOOKING_DAY_KEY_INVALID', message: 'dayKey must be YYYY-MM-DD' });
    const phone = normalizePhone(input.patientPhone);
    if (!phone) throw new BadRequestException({ code: 'BOOKING_PHONE_REQUIRED', message: 'A phone number is required' });
    const name = (input.patientName ?? '').trim();
    if (name.length < 2) throw new BadRequestException({ code: 'BOOKING_NAME_REQUIRED', message: 'A name is required' });
    const service = await this.prisma.branchService.findUnique({
      where: { id: input.branchServiceId },
      select: { id: true, isActive: true, branch: { select: { isActive: true, organization: { select: { verificationStatus: true } } } } },
    });
    if (!service || !service.isActive || !service.branch.isActive)
      throw new NotFoundException({ code: 'BOOKING_SERVICE_INACTIVE', message: 'Service is not available' });
    // A doctor the patient named must exist; one that does not is a typo, not a wish, and refusing it is kinder than
    // putting them in a line that will never offer them a time with him.
    if (input.doctorId) {
      const doctor = await this.prisma.doctorProfile.findUnique({ where: { id: input.doctorId }, select: { id: true } });
      if (!doctor) throw new NotFoundException({ code: 'BOOKING_DOCTOR_NOT_FOUND', message: 'Doctor not found' });
    }
    const token = newToken();
    const now = new Date();
    const entry = await this.prisma.slotWaitlistEntry.create({
      data: {
        branchServiceId: service.id,
        dayKey: input.dayKey,
        patientName: name,
        patientPhone: phone,
        doctorId: input.doctorId ?? null,
        tokenHash: hash(token),
        tokenExpiresAt: new Date(now.getTime() + ENTRY_TOKEN_DAYS * 24 * 3_600_000),
      },
      select: { id: true, createdAt: true },
    });
    const ahead = await this.prisma.slotWaitlistEntry.count({
      where: { branchServiceId: service.id, dayKey: input.dayKey, status: 'WAITING', createdAt: { lt: entry.createdAt } },
    });
    return { id: entry.id, position: ahead + 1, token, dayKey: input.dayKey };
  }

  /** The entry behind a link, if the secret is the one it was created with. */
  private async entryFor(entryId: string, token: string) {
    const entry = await this.prisma.slotWaitlistEntry.findUnique({
      where: { id: entryId },
      select: {
        id: true,
        status: true,
        dayKey: true,
        patientName: true,
        tokenHash: true,
        tokenExpiresAt: true,
        branchServiceId: true,
        doctorId: true,
        createdAt: true,
        branchService: {
          select: {
            medicalService: { select: { nameAr: true } },
            branch: { select: { id: true, name: true, organization: { select: { name: true } } } },
          },
        },
      },
    });
    if (!entry || !entry.tokenExpiresAt || entry.tokenExpiresAt <= new Date() || !sameSecret(token, entry.tokenHash))
      throw new UnauthorizedException({ code: 'WAITLIST_LINK_INVALID', message: 'اللينك ده مش صالح. سجّل في القايمة تاني.' });
    return entry;
  }

  /** The patient's own page: where they stand, and the time on offer right now if one is. */
  async status(entryId: string, token: string) {
    const entry = await this.entryFor(entryId, token);
    const offer = await this.prisma.waitlistOffer.findFirst({
      where: { entryId: entry.id, status: 'SENT', expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        expiresAt: true,
        slot: { select: { startsAt: true, endsAt: true } },
      },
    });
    const ahead =
      entry.status === 'WAITING'
        ? await this.prisma.slotWaitlistEntry.count({
            where: { branchServiceId: entry.branchServiceId, dayKey: entry.dayKey, status: 'WAITING', createdAt: { lt: entry.createdAt } },
          })
        : null;
    return {
      id: entry.id,
      status: entry.status,
      dayKey: entry.dayKey,
      clinic: entry.branchService.branch.organization.name,
      branch: entry.branchService.branch.name,
      service: entry.branchService.medicalService.nameAr,
      position: ahead === null ? null : ahead + 1,
      offer: offer ? { id: offer.id, expiresAt: offer.expiresAt, startsAt: offer.slot.startsAt, endsAt: offer.slot.endsAt, token } : null,
    };
  }

  /** One offer by its id and the secret in the patient's link, for the page that shows it. */
  async offerFor(offerId: string, token: string) {
    const offer = await this.prisma.waitlistOffer.findUnique({
      where: { id: offerId },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        tokenHash: true,
        entry: { select: { id: true, patientName: true, status: true, tokenHash: true } },
        slot: {
          select: {
            startsAt: true,
            endsAt: true,
            branchService: {
              select: {
                medicalService: { select: { nameAr: true } },
                branch: { select: { name: true, addressLine: true, organization: { select: { name: true } } } },
              },
            },
          },
        },
      },
    });
    if (!offer || !(sameSecret(token, offer.tokenHash) || sameSecret(token, offer.entry.tokenHash)))
      throw new UnauthorizedException({ code: 'WAITLIST_LINK_INVALID', message: 'اللينك ده مش صالح.' });
    return {
      id: offer.id,
      status: offer.status,
      expiresAt: offer.expiresAt,
      startsAt: offer.slot.startsAt,
      endsAt: offer.slot.endsAt,
      clinic: offer.slot.branchService.branch.organization.name,
      branch: offer.slot.branchService.branch.name,
      address: offer.slot.branchService.branch.addressLine,
      service: offer.slot.branchService.medicalService.nameAr,
      patientName: offer.entry.patientName,
      token,
    };
  }

  /**
   * «عايز الميعاد ده»: the patient takes the time that was offered to them.
   *
   * The booking is made here, not when the time freed up: a request nobody answered is not a request, and the clinic's
   * day should not fill with names that never said yes. The time is already kept by the hold the offer came with, so
   * taking it is one transaction: the booking, the hold becoming that booking, this offer accepted, and every other
   * offer on the same time superseded — the first to answer wins, and the others go back to waiting.
   */
  async acceptOffer(offerId: string, token: string) {
    const offer = await this.prisma.waitlistOffer.findUnique({
      where: { id: offerId },
      select: { tokenHash: true, entryId: true, entry: { select: { tokenHash: true } } },
    });
    // Two secrets open the same offer: the one in the notification, and the one the patient kept from the join screen.
    // A patient whose browser never took notifications still has a way in, and it is the same entry, not a new one.
    if (!offer || !(sameSecret(token, offer.tokenHash) || sameSecret(token, offer.entry.tokenHash)))
      throw new UnauthorizedException({ code: 'WAITLIST_LINK_INVALID', message: 'اللينك ده مش صالح.' });
    return this.takeOffer(offerId, { type: 'PATIENT' });
  }

  /** «مش هقدر»: they say no, and the time moves on to the next person at once instead of waiting out the window. */
  async declineOffer(offerId: string, token: string) {
    const offer = await this.prisma.waitlistOffer.findUnique({
      where: { id: offerId },
      select: { tokenHash: true, entry: { select: { tokenHash: true } } },
    });
    if (!offer || !(sameSecret(token, offer.tokenHash) || sameSecret(token, offer.entry.tokenHash)))
      throw new UnauthorizedException({ code: 'WAITLIST_LINK_INVALID', message: 'اللينك ده مش صالح.' });
    const now = new Date();
    const changed = await this.prisma.waitlistOffer.updateMany({
      where: { id: offerId, status: 'SENT' },
      data: { status: 'DECLINED', respondedAt: now },
    });
    if (changed.count !== 1) throw new ConflictException({ code: 'WAITLIST_OFFER_CLOSED', message: 'العرض ده خلص خلاص.' });
    const declined = await this.prisma.waitlistOffer.findUnique({ where: { id: offerId }, select: { entryId: true, slotId: true } });
    if (declined) {
      await this.prisma.slotWaitlistEntry.updateMany({ where: { id: declined.entryId, status: 'OFFERED' }, data: { status: 'CANCELLED' } });
      await this.offerToNext(declined.slotId);
    }
    return { ok: true };
  }

  /**
   * «شيل نفسي»: the patient takes their own name off the list, with the link they kept from the join screen.
   *
   * A person who changed their mind must not stay in a line they cannot leave, and must not be told «مقدرناش» for it.
   * An entry already answered or already gone is not a failure to show twice: the answer is the same either way, and the
   * screen can say «إنت مش في القايمة» without asking why. A live offer dies with the entry, its hold is handed back and
   * the time goes to the next person at once — the same courtesy «مش هقدر» gives, so a time is never kept for nobody.
   */
  async leave(entryId: string, token: string) {
    const entry = await this.prisma.slotWaitlistEntry.findUnique({
      where: { id: entryId },
      select: { tokenHash: true, tokenExpiresAt: true },
    });
    if (!entry || !sameSecret(token, entry.tokenHash) || !entry.tokenExpiresAt || entry.tokenExpiresAt <= new Date())
      throw new UnauthorizedException({ code: 'WAITLIST_LINK_INVALID', message: 'اللينك ده مش صالح.' });
    const now = new Date();
    const changed = await this.prisma.slotWaitlistEntry.updateMany({
      where: { id: entryId, status: { in: ['WAITING', 'OFFERED'] } },
      data: { status: 'CANCELLED' },
    });
    const live = await this.prisma.waitlistOffer.findMany({
      where: { entryId, status: 'SENT' },
      select: { id: true, slotId: true },
    });
    for (const offer of live) {
      const closed = await this.prisma.waitlistOffer.updateMany({
        where: { id: offer.id, status: 'SENT' },
        data: { status: 'SUPERSEDED', respondedAt: now },
      });
      if (!closed.count) continue;
      await this.prisma.slotHold.updateMany({
        where: { slotId: offer.slotId, releasedAt: null },
        data: { releasedAt: now, releaseReason: 'RELEASED' },
      });
      await this.offerToNext(offer.slotId);
    }
    return { ok: true, removed: changed.count === 1 };
  }

  /** Reception taking the time for the patient on the phone: the same answer, given by the desk. */
  async claimForPatient(organizationId: string, branchId: string, offerId: string, userId: string) {
    const offer = await this.prisma.waitlistOffer.findUnique({
      where: { id: offerId },
      select: { slot: { select: { branchService: { select: { branchId: true, branch: { select: { organizationId: true } } } } } } },
    });
    if (!offer || offer.slot.branchService.branchId !== branchId || offer.slot.branchService.branch.organizationId !== organizationId)
      throw new NotFoundException({ code: 'WAITLIST_OFFER_NOT_FOUND', message: 'Offer not found' });
    return this.takeOffer(offerId, { type: 'STAFF', userId });
  }

  /** The one transaction behind both answers: patient and desk take a time the same way, and the log says who. */
  private async takeOffer(offerId: string, actor: { type: 'PATIENT' } | { type: 'STAFF'; userId: string }) {
    const rules = await this.rules.get();
    const now = new Date();
    const result = await this.prisma.$transaction(
      async (tx) => {
        const offer = await tx.waitlistOffer.findUnique({
          where: { id: offerId },
          select: {
            id: true,
            status: true,
            expiresAt: true,
            slotId: true,
            entry: {
              select: {
                id: true,
                status: true,
                patientName: true,
                patientPhone: true,
                branchServiceId: true,
                branchService: { select: { branchId: true, medicalService: { select: { nameAr: true } } } },
              },
            },
            slot: { select: { id: true, startsAt: true, endsAt: true, doctorId: true, status: true } },
          },
        });
        if (!offer) throw new NotFoundException({ code: 'WAITLIST_OFFER_NOT_FOUND', message: 'Offer not found' });
        if (offer.status !== 'SENT' || offer.expiresAt <= now)
          throw new ConflictException({ code: 'WAITLIST_OFFER_CLOSED', message: 'الميعاد ده خلص وقته، وهنبلغك أول ما يفضى غيره.' });
        const hold = await tx.slotHold.findFirst({
          where: { slotId: offer.slotId, releasedAt: null, expiresAt: { gt: now } },
          select: { id: true },
        });
        if (!hold)
          throw new ConflictException({ code: 'WAITLIST_OFFER_CLOSED', message: 'الميعاد ده خلص وقته، وهنبلغك أول ما يفضى غيره.' });
        const booking = await tx.booking.create({
          data: {
            publicReference: `MTB-${randomBytes(5).toString('hex').toUpperCase()}`,
            patientProfileId: await this.patientProfileFor(tx, offer.entry.patientPhone, offer.entry.patientName),
            patientNameSnapshot: offer.entry.patientName,
            patientPhoneSnapshot: offer.entry.patientPhone,
            branchId: offer.entry.branchService.branchId,
            branchServiceId: offer.entry.branchServiceId,
            doctorId: offer.slot.doctorId,
            // A request, not a confirmed visit: the clinic still decides, and it has the phone number to call. It names
            // the time that opened and owns no slot — what keeps the time is the hold, which becomes this booking's.
            status: BookingStatus.PENDING,
            mode: BookingMode.REQUEST,
            preferredStartAt: offer.slot.startsAt,
            operationalNote: 'من قايمة الانتظار: الميعاد اتفتح بعد إلغاء حجز قبله',
            idempotencyKey: `waitlist-${offer.entry.id}`,
            manageTokenHash: hash(randomBytes(32).toString('base64url')),
            manageTokenExpiresAt: computeManageTokenExpiry(now, offer.slot.startsAt),
            expiresAt: computePendingExpiry(now, offer.slot.startsAt, rules.pendingRequestTtlHours * 60 * 60 * 1000),
          },
          select: { id: true, publicReference: true },
        });
        await tx.slotHold.update({
          where: { id: hold.id },
          data: { bookingId: booking.id, waitlistEntryId: offer.entry.id },
        });
        await tx.waitlistOffer.update({
          where: { id: offer.id },
          data: { status: 'ACCEPTED', respondedAt: now, bookingId: booking.id },
        });
        await tx.slotWaitlistEntry.update({
          where: { id: offer.entry.id },
          data: { status: 'CLAIMED', claimedAt: now, bookingId: booking.id },
        });
        // Everyone else who was told about this time goes back in line for the next one that frees up.
        const others = await tx.waitlistOffer.findMany({
          where: { slotId: offer.slotId, status: 'SENT', id: { not: offer.id } },
          select: { id: true, entryId: true },
        });
        if (others.length) {
          await tx.waitlistOffer.updateMany({
            where: { id: { in: others.map((o) => o.id) } },
            data: { status: 'SUPERSEDED', respondedAt: now },
          });
          await tx.slotWaitlistEntry.updateMany({
            where: { id: { in: others.map((o) => o.entryId) }, status: 'OFFERED' },
            data: { status: 'WAITING', offeredAt: null },
          });
        }
        await tx.bookingEvent.create({
          data: {
            bookingId: booking.id,
            eventType: 'BOOKING_CREATED',
            newStatus: BookingStatus.PENDING,
            metadata: { source: 'WAITLIST', waitlistOfferId: offer.id },
          },
        });
        await tx.bookingConsent.create({
          data: {
            bookingId: booking.id,
            version: BOOKING_CONSENT_VERSION,
            textAr: BOOKING_CONSENT_TEXT,
            textSha256: BOOKING_CONSENT_SHA256,
            channel: 'WEBSITE',
          },
        });
        await tx.auditLog.create({
          data: {
            action: 'WAITLIST_OFFER_ACCEPTED',
            entityType: 'BOOKING',
            entityId: booking.id,
            actorType: actor.type === 'STAFF' ? AuditActorType.USER : AuditActorType.SYSTEM,
            actorUserId: actor.type === 'STAFF' ? actor.userId : null,
            metadata: { waitlistOfferId: offer.id, waitlistEntryId: offer.entry.id, slotId: offer.slotId, by: actor.type },
          },
        });
        await tx.notificationOutbox.create({
          data: {
            eventKey: `booking-created:${booking.id}`,
            eventType: 'BOOKING_CREATED',
            aggregateType: 'BOOKING',
            aggregateId: booking.id,
            payload: { bookingId: booking.id, publicReference: booking.publicReference },
          },
        });
        return { bookingId: booking.id, publicReference: booking.publicReference, startsAt: offer.slot.startsAt };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10000 },
    );
    // The clinic's bell and its day screen want this at once, not on the next tick.
    this.outbox.kick();
    return result;
  }

  private async patientProfileFor(tx: Prisma.TransactionClient, phone: string, fullName: string): Promise<string> {
    const existing = await tx.patientProfile.findFirst({ where: { phone }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    if (existing) return existing.id;
    const created = await tx.patientProfile.create({ data: { fullName, phone }, select: { id: true } });
    return created.id;
  }

  /** Offering one slot to the next people in line, outside any caller's transaction, and telling them about it. */
  private async offerToNext(slotId: string) {
    const settings = await this.settings();
    if (!settings.enabled) return null;
    const created = await this.prisma.$transaction((tx) =>
      offerNextForSlot(tx, { slotId, notifyCount: settings.notifyCount, holdMinutes: settings.offerMinutes }),
    );
    if (created) await this.notify(created.offers);
    return created;
  }

  /** Tells every patient who was offered a time, on every browser they asked to hear on. Never throws at the caller. */
  async notify(offers: CreatedOffer[]) {
    for (const offer of offers) {
      try {
        await this.push.sendWaitlistOffer(offer.offerId, offer.token);
      } catch (e) {
        this.logger.warn(`waitlist offer ${offer.offerId} not pushed: ${(e as Error).message}`);
      }
    }
  }

  /**
   * The minute's work: offers whose window ran out, and the times they were keeping go on to the next people in line.
   *
   * Nothing here is what ends an offer — the deadline is what does, and every read compares it with the clock — this only
   * tidies the rows, says so in the audit log, and gives the time a second chance with the next person before it goes
   * back to everyone.
   */
  async sweep(now = new Date()) {
    const due = await this.prisma.waitlistOffer.findMany({
      where: { status: 'SENT', expiresAt: { lte: now } },
      select: { id: true, entryId: true, slotId: true },
      take: 200,
    });
    if (!due.length) return { expired: 0, offered: 0 };
    const bySlot = new Map<string, { offerIds: string[]; entryIds: string[] }>();
    for (const row of due) {
      const bucket = bySlot.get(row.slotId) ?? { offerIds: [], entryIds: [] };
      bucket.offerIds.push(row.id);
      bucket.entryIds.push(row.entryId);
      bySlot.set(row.slotId, bucket);
    }
    let expired = 0;
    for (const [slotId, bucket] of bySlot) {
      try {
        expired += await this.prisma.$transaction(async (tx) => {
          const closed = await tx.waitlistOffer.updateMany({
            where: { id: { in: bucket.offerIds }, status: 'SENT' },
            data: { status: 'EXPIRED', respondedAt: now },
          });
          if (!closed.count) return 0;
          await tx.slotWaitlistEntry.updateMany({
            where: { id: { in: bucket.entryIds }, status: 'OFFERED' },
            data: { status: 'EXPIRED' },
          });
          // The window ended, so the record of the time being kept ends with it: the clock already freed the slot.
          await tx.slotHold.updateMany({
            where: { slotId, releasedAt: null, expiresAt: { lte: now } },
            data: { releasedAt: now, releaseReason: 'EXPIRED' },
          });
          await tx.auditLog.create({
            data: {
              action: 'WAITLIST_OFFER_EXPIRED',
              entityType: 'SLOT',
              entityId: slotId,
              actorType: 'SYSTEM',
              metadata: { offers: closed.count },
            },
          });
          return closed.count;
        });
      } catch (e) {
        this.logger.warn(`waitlist expiry failed for slot ${slotId}: ${(e as Error).message}`);
      }
    }
    let offered = 0;
    for (const slotId of bySlot.keys()) {
      try {
        const next = await this.offerToNext(slotId);
        if (next) offered += next.offers.length;
      } catch (e) {
        this.logger.warn(`waitlist re-offer failed for slot ${slotId}: ${(e as Error).message}`);
      }
    }
    return { expired, offered };
  }

  /**
   * The clinic's own list: who is waiting, for which day, and what was offered to whom. Reception lives on this list
   * when a patient walks in saying «أنا مسجل في قايمة الانتظار».
   */
  async listForBranch(organizationId: string, branchId: string, query: { date?: string; includeClosed?: boolean }) {
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, organizationId }, select: { id: true } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Branch not found' });
    const now = new Date();
    const rows = await this.prisma.slotWaitlistEntry.findMany({
      where: {
        branchService: { branchId },
        ...(query.date ? { dayKey: query.date } : {}),
        ...(query.includeClosed ? {} : { status: { in: ['WAITING', 'OFFERED'] } }),
      },
      orderBy: [{ dayKey: 'asc' }, { createdAt: 'asc' }],
      take: 200,
      select: {
        id: true,
        dayKey: true,
        patientName: true,
        patientPhone: true,
        status: true,
        createdAt: true,
        offeredAt: true,
        doctor: { select: { fullName: true } },
        branchService: {
          select: {
            medicalService: { select: { nameAr: true } },
            branch: { select: { name: true, organization: { select: { name: true } } } },
          },
        },
        offers: {
          where: { status: 'SENT', expiresAt: { gt: now } },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, expiresAt: true, slot: { select: { startsAt: true } } },
        },
      },
    });
    return {
      items: rows.map<WaitlistRow>((row) => ({
        id: row.id,
        dayKey: row.dayKey,
        patientName: row.patientName,
        patientPhone: row.patientPhone,
        status: row.status,
        position: null,
        createdAt: row.createdAt,
        offeredAt: row.offeredAt,
        offer: row.offers[0] ? { id: row.offers[0].id, expiresAt: row.offers[0].expiresAt, startsAt: row.offers[0].slot.startsAt } : null,
        doctorName: row.doctor?.fullName ?? null,
        serviceName: row.branchService.medicalService.nameAr,
        branchName: row.branchService.branch.name,
        clinicName: row.branchService.branch.organization.name,
      })),
      now,
    };
  }

  /** The panel's list: every clinic, filterable, newest first, with the same facts reception sees. */
  async listForAdmin(query: { clinic?: string; status?: string; date?: string }) {
    const rows = await this.prisma.slotWaitlistEntry.findMany({
      where: {
        ...(query.status ? { status: query.status as 'WAITING' } : {}),
        ...(query.date ? { dayKey: query.date } : {}),
        ...(query.clinic ? { branchService: { branch: { organizationId: query.clinic } } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true,
        dayKey: true,
        patientName: true,
        patientPhone: true,
        status: true,
        createdAt: true,
        offeredAt: true,
        doctor: { select: { fullName: true } },
        branchService: {
          select: {
            medicalService: { select: { nameAr: true } },
            branch: { select: { name: true, organization: { select: { name: true } } } },
          },
        },
        offers: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, status: true, expiresAt: true, slot: { select: { startsAt: true } } },
        },
      },
    });
    return {
      items: rows.map((row) => ({
        id: row.id,
        dayKey: row.dayKey,
        patientName: row.patientName,
        patientPhone: row.patientPhone,
        status: row.status,
        createdAt: row.createdAt,
        offeredAt: row.offeredAt,
        doctorName: row.doctor?.fullName ?? null,
        serviceName: row.branchService.medicalService.nameAr,
        branchName: row.branchService.branch.name,
        clinicName: row.branchService.branch.organization.name,
        lastOffer: row.offers[0]
          ? { status: row.offers[0].status, expiresAt: row.offers[0].expiresAt, startsAt: row.offers[0].slot.startsAt }
          : null,
      })),
    };
  }

  /** A browser asking to hear about one entry. The entry's own secret is the proof, like a booking's management token. */
  async subscribePush(entryId: string, token: string, subscription: { endpoint: string; keys: { p256dh: string; auth: string } }) {
    const entry = await this.entryFor(entryId, token);
    if (entry.status !== 'WAITING' && entry.status !== 'OFFERED')
      throw new ConflictException({ code: 'WAITLIST_ENTRY_CLOSED', message: 'الدور ده خلص، فمش هينفع يتفعل عليه إشعار.' });
    await this.push.subscribeWaitlistEntry(entry.id, subscription);
    return { ok: true, status: entry.status };
  }

  /** The patient turns it off on this browser. */
  async unsubscribePush(entryId: string, token: string, endpoint: string) {
    const entry = await this.entryFor(entryId, token);
    return this.push.unsubscribeWaitlistEntry(entry.id, endpoint);
  }
}
