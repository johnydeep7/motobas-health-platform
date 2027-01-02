import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ERASED_NAME } from '../booking/booking.service';
import { medicalRecordAccess } from '../medical-record/medical-record-access';
import { PrismaService } from '../prisma/prisma.service';
import { addDays, localDateTimeToUtc, parseLocalDate } from '../scheduling/scheduling.time';
import { FeaturesService } from '../growth/features.service';
import { isTestPatient } from '../common/test-patients';

/** A booking's money, as one number, from one place: the basis the doctor's profile carries. */
export type IncomeBasis = 'PER_VISIT' | 'SHARE';

/**
 * What the doctor earned from the visits that actually happened. PER_VISIT adds up the price of each completed visit;
 * SHARE takes the doctor's percentage of the same total. Both read the price recorded on the service at the time of
 * reading, and both are computed here and nowhere else, so the doctor's screen, the clinic and any report agree.
 *
 * PER_VISIT is not a placeholder default: it is the owner's own decision, given on 15 December 2026 - the doctor takes
 * the whole consultation price for each visit he sees. The per-doctor setting stays because a clinic that pays a share
 * has to be able to say so, and that is an exception to his rule, not a second rule.
 *
 * The prices come in, not a total, so the same call can say how the figure was reached: `unitPrice` is the price of a
 * visit when every visit carried the same one, and `averagePrice` covers a doctor whose services cost different amounts.
 */
export function doctorIncome(basis: string, sharePercent: number | null, prices: number[]) {
  const mode: IncomeBasis = basis === 'SHARE' ? 'SHARE' : 'PER_VISIT';
  const share = mode === 'SHARE' ? Math.min(Math.max(sharePercent ?? 0, 0), 100) : null;
  const completedVisits = prices.length;
  const revenue = prices.reduce((sum, price) => sum + price, 0);
  const amount = mode === 'SHARE' ? Math.round((revenue * (share ?? 0)) / 100) : Math.round(revenue);
  const distinct = [...new Set(prices.map((price) => Math.round(price)))];
  return {
    basis: mode,
    sharePercent: share,
    completedVisits,
    revenue: Math.round(revenue),
    amount,
    /** The one price of a visit, when every visit cost the same; null when they did not. */
    unitPrice: distinct.length === 1 ? distinct[0] : null,
    averagePrice: completedVisits ? Math.round(revenue / completedVisits) : null,
  };
}

const ACTIVE = ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] as const;
const DAY_MS = 86_400_000;
const WINDOW_DAYS = 30;

/**
 * The doctor's own page, in one read: his day, his numbers, the patients who come back to him and what they said
 * about him. Everything is scoped to the doctor profile behind the signed-in account, so a doctor can never see
 * another doctor's book, and the clinic's whole day is never in it.
 */
@Injectable()
export class DoctorDashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
  ) {}

  private async profile(userId: string) {
    const doctor = await this.prisma.doctorProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        fullName: true,
        photoUrl: true,
        professionalBio: true,
        verification: true,
        incomeBasis: true,
        incomeSharePercent: true,
        specialties: { select: { specialty: { select: { nameAr: true } } } },
        organizationLinks: {
          where: { isActive: true },
          select: { branch: { select: { id: true, name: true, organization: { select: { id: true, name: true } } } } },
        },
      },
    });
    if (!doctor) throw new NotFoundException({ code: 'DOCTOR_PROFILE_MISSING', message: 'No doctor profile is linked to this account' });
    return doctor;
  }

  /**
   * The clinics and branches this doctor still works at. A doctor profile outlives the membership it came with, so the
   * booking alone is not a permission: a doctor taken off a clinic's team keeps his old bookings in the database, and
   * their names and numbers must stop reaching him the moment his membership stops being ACTIVE. Branch-wide
   * membership (branchId null) covers every branch of that clinic; a branch membership covers that branch only.
   */
  private async teamScope(userId: string) {
    const rows = await this.prisma.organizationMembership.findMany({
      where: { userId, status: 'ACTIVE' },
      select: { organizationId: true, branchId: true },
    });
    return (organizationId: string, branchId: string) =>
      rows.some((m) => m.organizationId === organizationId && (m.branchId === null || m.branchId === branchId));
  }

  async summary(userId: string, date: string) {
    const doctor = await this.profile(userId);
    const dayStart = localDateTimeToUtc(date, '00:00');
    const nextDay = addDays(parseLocalDate(date), 1).toISOString().slice(0, 10);
    const dayEnd = localDateTimeToUtc(nextDay, '00:00');
    const windowStart = new Date(dayStart.getTime() - (WINDOW_DAYS - 1) * DAY_MS);

    const onTeam = await this.teamScope(userId);
    const allRows = await this.prisma.booking.findMany({
      where: {
        doctorId: doctor.id,
        OR: [
          { confirmedStartAt: { gte: windowStart, lt: dayEnd } },
          { confirmedStartAt: null, preferredStartAt: { gte: windowStart, lt: dayEnd } },
        ],
      },
      orderBy: [{ confirmedStartAt: 'asc' }, { preferredStartAt: 'asc' }],
      take: 3000,
      select: {
        id: true,
        publicReference: true,
        patientNameSnapshot: true,
        patientPhoneSnapshot: true,
        status: true,
        mode: true,
        confirmedStartAt: true,
        preferredStartAt: true,
        createdAt: true,
        branchService: {
          select: {
            price: true,
            currency: true,
            medicalService: { select: { nameAr: true } },
            branch: { select: { id: true, name: true, organizationId: true } },
          },
        },
      },
    });

    // Only the clinics where he is still on the team: a revoked doctor's page reads empty, not his old patients.
    const rows = allRows.filter((r) => onTeam(r.branchService.branch.organizationId, r.branchService.branch.id));
    const at = (r: { confirmedStartAt: Date | null; preferredStartAt: Date | null }) => r.confirmedStartAt ?? r.preferredStartAt;
    const inDay = (r: (typeof rows)[number]) => {
      const t = at(r);
      return !!t && t >= dayStart && t < dayEnd;
    };
    const todayRows = rows.filter(inDay);
    const today = todayRows.map((r) => ({
      id: r.id,
      publicReference: r.publicReference,
      patientName: r.patientNameSnapshot,
      // The doctor sees the number of his own patient: he is the one who calls about a result or a late arrival, and
      // three digits are not a number. The list is his own day, read by him, behind his own sign-in.
      patientPhone: r.patientPhoneSnapshot,
      phoneTail: r.patientPhoneSnapshot.slice(-3),
      time: at(r),
      status: r.status,
      mode: r.mode,
      checkedIn: r.status === 'CHECKED_IN',
      // «الملف الطبي»: the same rule the API enforces, handed to the screen so the button is drawn from the server.
      medicalRecord: medicalRecordAccess({
        status: r.status,
        erased: r.patientNameSnapshot === ERASED_NAME,
        confirmedStartAt: r.confirmedStartAt,
        preferredStartAt: r.preferredStartAt,
        createdAt: r.createdAt,
      }),
      service: r.branchService.medicalService.nameAr,
      branch: r.branchService.branch.name,
      branchId: r.branchService.branch.id,
      organizationId: r.branchService.branch.organizationId,
    }));

    const completed = rows.filter((r) => r.status === 'COMPLETED');
    const weekStart = new Date(dayStart.getTime() - 6 * DAY_MS);
    const count = (list: (typeof rows)[number][], status: string) => list.filter((r) => r.status === status).length;
    const revenueOf = (list: (typeof rows)[number][]) =>
      list.reduce((sum, r) => sum + (r.branchService.price ? Number(r.branchService.price) : 0), 0);
    const weekCompleted = completed.filter((r) => {
      const t = at(r);
      return !!t && t >= weekStart && t < dayEnd;
    });
    const todayCompleted = completed.filter(inDay);

    // The patients who came back to him: everyone he saw, with how often, and when the last time was.
    const byPatient = new Map<string, { name: string; phone: string; phoneTail: string; visits: number; lastVisit: Date | null }>();
    for (const r of rows) {
      if (!ACTIVE.includes(r.status as (typeof ACTIVE)[number])) continue;
      const key = r.patientPhoneSnapshot;
      const seen = byPatient.get(key) ?? {
        name: r.patientNameSnapshot,
        phone: key,
        phoneTail: key.slice(-3),
        visits: 0,
        lastVisit: null,
      };
      seen.name = r.patientNameSnapshot;
      if (r.status === 'COMPLETED') {
        seen.visits += 1;
        const t = at(r);
        if (t && (!seen.lastVisit || t > seen.lastVisit)) seen.lastVisit = t;
      }
      byPatient.set(key, seen);
    }
    const patients = [...byPatient.values()].sort((a, b) => (b.lastVisit?.getTime() ?? 0) - (a.lastVisit?.getTime() ?? 0));
    const returning = patients.filter((p) => p.visits >= 2);

    const monthRevenue = revenueOf(completed);
    const income = doctorIncome(
      doctor.incomeBasis,
      doctor.incomeSharePercent,
      completed.map((r) => (r.branchService.price ? Number(r.branchService.price) : 0)),
    );

    const reviews = await this.prisma.visitReview.findMany({
      where: { doctorId: doctor.id, hiddenAt: null },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, rating: true, comment: true, patientLabel: true, createdAt: true, replyText: true, repliedAt: true },
    });
    const ratingAgg = await this.prisma.visitReview.aggregate({
      where: { doctorId: doctor.id, hiddenAt: null },
      _avg: { rating: true },
      _count: { _all: true },
    });

    return {
      date,
      doctor: {
        id: doctor.id,
        fullName: doctor.fullName,
        photoUrl: doctor.photoUrl,
        verification: doctor.verification,
        specialties: doctor.specialties.map((s) => s.specialty.nameAr),
        branches: doctor.organizationLinks.map((l) => ({
          id: l.branch.id,
          name: l.branch.name,
          clinic: l.branch.organization.name,
          organizationId: l.branch.organization.id,
        })),
      },
      today: {
        bookings: today.length,
        completed: todayCompleted.length,
        remaining: today.filter((r) => ['PENDING', 'CONFIRMED', 'CHECKED_IN'].includes(r.status)).length,
        items: today,
      },
      numbers: {
        windowDays: WINDOW_DAYS,
        today: { booked: today.length, completed: todayCompleted.length },
        week: { completed: weekCompleted.length, revenue: Math.round(revenueOf(weekCompleted)) },
        month: {
          booked: rows.filter((r) => ACTIVE.includes(r.status as (typeof ACTIVE)[number])).length,
          completed: completed.length,
          cancelled: count(rows, 'CANCELLED'),
          noShow: count(rows, 'NO_SHOW'),
          distinctPatients: patients.length,
          returningPatients: returning.length,
          revenue: Math.round(monthRevenue),
        },
        income,
      },
      patients: patients.slice(0, 50),
      reviews: {
        count: ratingAgg._count._all,
        average: ratingAgg._avg.rating === null ? null : Math.round(ratingAgg._avg.rating * 10) / 10,
        items: reviews,
      },
    };
  }

  /** His own bookings, split the way he reads them: what is still ahead, and what already happened. */
  async bookings(userId: string, filter: 'upcoming' | 'past', date: string) {
    const doctor = await this.profile(userId);
    const onTeam = await this.teamScope(userId);
    const dayEnd = localDateTimeToUtc(addDays(parseLocalDate(date), 1).toISOString().slice(0, 10), '00:00');
    const allRows = await this.prisma.booking.findMany({
      where: {
        doctorId: doctor.id,
        ...(filter === 'upcoming'
          ? {
              status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] },
              OR: [{ confirmedStartAt: { gte: new Date() } }, { confirmedStartAt: null, preferredStartAt: { gte: new Date() } }],
            }
          : { OR: [{ status: { in: ['COMPLETED', 'NO_SHOW', 'CANCELLED'] } }, { confirmedStartAt: { lt: new Date() } }] }),
      },
      orderBy:
        filter === 'upcoming'
          ? [{ confirmedStartAt: 'asc' }, { preferredStartAt: 'asc' }]
          : [{ confirmedStartAt: 'desc' }, { preferredStartAt: 'desc' }],
      take: 100,
      select: {
        id: true,
        publicReference: true,
        patientNameSnapshot: true,
        patientPhoneSnapshot: true,
        status: true,
        mode: true,
        confirmedStartAt: true,
        preferredStartAt: true,
        createdAt: true,
        branchService: {
          select: { medicalService: { select: { nameAr: true } }, branch: { select: { id: true, name: true, organizationId: true } } },
        },
        visitNote: { select: { bodyAr: true, updatedAt: true, diagnosisTag: { select: { id: true, nameAr: true } } } },
        // «نموذج التخصص»: what he answered on this visit, handed back with the visit so the screen opens filled. The
        // values are his own patient's, on his own booking; with the master switch off they are not sent at all.
        formEntry: { select: { answers: true } },
      },
    });
    const rows = allRows.filter((r) => onTeam(r.branchService.branch.organizationId, r.branchService.branch.id));
    const formOpen = await this.features.isOn('SPECIALTY_VISIT_FORMS');
    return {
      count: rows.length,
      bookings: rows.map((r) => ({
        id: r.id,
        publicReference: r.publicReference,
        patientName: r.patientNameSnapshot,
        // His own patient, his own call: the number, not its last three digits.
        patientPhone: r.patientPhoneSnapshot,
        phoneTail: r.patientPhoneSnapshot.slice(-3),
        status: r.status,
        mode: r.mode,
        time: r.confirmedStartAt ?? r.preferredStartAt,
        checkedIn: r.status === 'CHECKED_IN',
        medicalRecord: medicalRecordAccess({
          status: r.status,
          erased: r.patientNameSnapshot === ERASED_NAME,
          confirmedStartAt: r.confirmedStartAt,
          preferredStartAt: r.preferredStartAt,
          createdAt: r.createdAt,
        }),
        service: r.branchService.medicalService.nameAr,
        branch: r.branchService.branch.name,
        note: r.visitNote?.bodyAr ?? null,
        noteUpdatedAt: r.visitNote?.updatedAt ?? null,
        diagnosisTag: r.visitNote?.diagnosisTag ? { id: r.visitNote.diagnosisTag.id, nameAr: r.visitNote.diagnosisTag.nameAr } : null,
        formAnswers: formOpen ? ((r.formEntry?.answers as Record<string, unknown> | undefined) ?? null) : null,
      })),
      dayEnd: dayEnd.toISOString(),
    };
  }

  /**
   * The doctor's short note on one visit that happened: his words, the condition, the advice, in a few lines. Only a
   * visit that is his own, only after it was completed, and only while there is somebody allowed to read it back: the
   * visit log opened by a booking's own code, or the patient's own confirmed account. Health information is not
   * collected for nothing, so a note nobody could read is refused instead of stored.
   */
  async saveVisitNote(userId: string, bookingId: string, text: string, diagnosisTagId?: string | null) {
    const doctor = await this.profile(userId);
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: { id: true, doctorId: true, branchId: true, status: true, patientPhoneSnapshot: true },
    });
    if (!booking) throw new NotFoundException({ code: 'DOCTOR_BOOKING_NOT_FOUND', message: 'Booking not found' });
    // Both readers are sold per package, so the clinic behind this booking is what decides — the note is only stored
    // while somebody on this clinic's stage could read it back.
    const clinic = await this.prisma.branch.findUnique({ where: { id: booking.branchId }, select: { organizationId: true } });
    const readable =
      (await this.features.featureOpenForClinic(clinic?.organizationId, 'VISIT_LOG')) ||
      (await this.features.featureOpenForClinic(clinic?.organizationId, 'PATIENT_ACCOUNT'));
    if (!readable) throw new NotFoundException({ code: 'BOOKING_VISIT_LOG_OFF', message: 'Visit log is not enabled' });
    if (booking.doctorId !== doctor.id)
      throw new ForbiddenException({ code: 'DOCTOR_VISIT_NOT_YOURS', message: 'This visit is not yours' });
    if (booking.status !== 'COMPLETED')
      throw new ConflictException({ code: 'DOCTOR_NOTE_AFTER_VISIT', message: 'A note is written after the visit is completed' });
    const body = text.trim().slice(0, 1200);
    if (!body) return this.clearVisitNote(userId, bookingId);
    // The label comes from the owner's list and nowhere else: a tag he hid is not accepted on a new visit, while a
    // visit that already carries one keeps it.
    // The tag is a diagnosis on a real patient, so it waits for the owner's switch and the legal decision. With it off
    // the note is still saved - the doctor's words are his own record - and only the label is left out.
    const tagOpen =
      (await this.features.featureOpenForClinic(clinic?.organizationId, 'VISIT_DIAGNOSIS_TAG')) ||
      isTestPatient(booking.patientPhoneSnapshot);
    const tagId = diagnosisTagId && tagOpen ? diagnosisTagId : null;
    if (tagId) {
      const tag = await this.prisma.diagnosisTag.findFirst({ where: { id: tagId, isActive: true }, select: { id: true } });
      if (!tag) throw new BadRequestException('وسم التشخيص ده مش متاح');
    }
    const saved = await this.prisma.visitNote.upsert({
      where: { bookingId: booking.id },
      create: { bookingId: booking.id, doctorId: doctor.id, branchId: booking.branchId, bodyAr: body, diagnosisTagId: tagId },
      update: { bodyAr: body, doctorId: doctor.id, branchId: booking.branchId, diagnosisTagId: tagId },
      select: { id: true, bookingId: true, bodyAr: true, updatedAt: true, diagnosisTag: { select: { id: true, nameAr: true } } },
    });
    await this.prisma.auditLog.create({
      data: {
        actorUserId: userId,
        action: 'VISIT_NOTE_SAVED',
        entityType: 'VisitNote',
        entityId: saved.id,
        metadata: { bookingId: booking.id, diagnosisTagId: saved.diagnosisTag?.id ?? null },
      },
    });
    return saved;
  }

  /**
   * The labels he may put on a visit: the owner's list, the active ones, in the owner's order. Read here rather than
   * per clinic because the list is the platform's, not one clinic's, and a doctor who works in two places picks from
   * the same words in both.
   */
  async diagnosisTags() {
    // No picker while the switch is closed: an option the server would refuse is a trap, not a feature.
    if (!(await this.features.isOn('VISIT_DIAGNOSIS_TAG'))) return [];
    return this.prisma.diagnosisTag.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
      select: { id: true, nameAr: true },
    });
  }

  /** The doctor takes his own note back off a visit. The row goes, so the patient's log shows no note at all. */
  async clearVisitNote(userId: string, bookingId: string) {
    const doctor = await this.profile(userId);
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, select: { id: true, doctorId: true } });
    if (!booking) throw new NotFoundException({ code: 'DOCTOR_BOOKING_NOT_FOUND', message: 'Booking not found' });
    if (booking.doctorId !== doctor.id)
      throw new ForbiddenException({ code: 'DOCTOR_VISIT_NOT_YOURS', message: 'This visit is not yours' });
    const removed = await this.prisma.visitNote.deleteMany({ where: { bookingId: booking.id, doctorId: doctor.id } });
    if (removed.count) {
      await this.prisma.auditLog.create({
        data: {
          actorUserId: userId,
          action: 'VISIT_NOTE_CLEARED',
          entityType: 'VisitNote',
          entityId: booking.id,
          metadata: { bookingId: booking.id },
        },
      });
    }
    return { cleared: removed.count > 0 };
  }

  /** The doctor answers one review of his own. Never someone else's. */
  async replyToReview(userId: string, reviewId: string, text: string) {
    const doctor = await this.profile(userId);
    const review = await this.prisma.visitReview.findUnique({ where: { id: reviewId }, select: { id: true, doctorId: true } });
    if (!review) throw new NotFoundException({ code: 'DOCTOR_REVIEW_NOT_FOUND', message: 'Review not found' });
    if (review.doctorId !== doctor.id)
      throw new ForbiddenException({ code: 'DOCTOR_REVIEW_NOT_YOURS', message: 'This review is not about you' });
    const reply = text.trim().slice(0, 600);
    const updated = await this.prisma.visitReview.update({
      where: { id: review.id },
      data: { replyText: reply || null, repliedAt: reply ? new Date() : null },
      select: { id: true, replyText: true, repliedAt: true },
    });
    await this.prisma.auditLog.create({
      data: {
        actorUserId: userId,
        action: 'VISIT_REVIEW_REPLIED',
        entityType: 'VisitReview',
        entityId: review.id,
        metadata: { cleared: !reply },
      },
    });
    return updated;
  }

  /**
   * The clinic's own view of what patients said, for the owner or manager: every review of its visits, the summary,
   * and the same summary for each doctor, so he can see who patients are pleased with without opening a hundred rows.
   */
  async reviewsForOrganization(organizationId: string, doctorId?: string) {
    // A review the platform admin took down is not part of anything the clinic reads.
    const where = { booking: { branchService: { branch: { organizationId } } }, hiddenAt: null, ...(doctorId ? { doctorId } : {}) };
    const rows = await this.prisma.visitReview.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        rating: true,
        comment: true,
        patientLabel: true,
        createdAt: true,
        replyText: true,
        repliedAt: true,
        doctor: { select: { id: true, fullName: true } },
        booking: {
          select: { branchService: { select: { medicalService: { select: { nameAr: true } }, branch: { select: { name: true } } } } },
        },
      },
    });
    const agg = await this.prisma.visitReview.aggregate({ where, _avg: { rating: true }, _count: { _all: true } });
    // Per doctor, over every review of the clinic and not only the hundred above: a rating summary that silently stops
    // at the last page is a number the owner would read as the whole truth.
    const grouped = await this.prisma.visitReview.groupBy({
      by: ['doctorId'],
      where,
      _avg: { rating: true },
      _count: { _all: true },
    });
    const doctorIds = grouped.map((g) => g.doctorId).filter((id): id is string => !!id);
    const names = doctorIds.length
      ? await this.prisma.doctorProfile.findMany({ where: { id: { in: doctorIds } }, select: { id: true, fullName: true } })
      : [];
    const nameOf = new Map(names.map((d) => [d.id, d.fullName]));
    return {
      count: agg._count._all,
      average: agg._avg.rating === null ? null : Math.round(agg._avg.rating * 10) / 10,
      items: rows,
      doctors: grouped
        .map((g) => ({
          id: g.doctorId,
          fullName: g.doctorId ? (nameOf.get(g.doctorId) ?? 'طبيب') : 'من غير دكتور',
          count: g._count._all,
          average: g._avg.rating === null ? null : Math.round(g._avg.rating * 10) / 10,
        }))
        .sort((a, b) => b.count - a.count),
    };
  }
}
