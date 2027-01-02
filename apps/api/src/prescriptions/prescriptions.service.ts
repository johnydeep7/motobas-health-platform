import { BadRequestException, ConflictException, ForbiddenException, GoneException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AuditActorType } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturesService } from '../growth/features.service';
import { BookingService } from '../booking/booking.service';
import { SavePrescriptionDto } from './prescriptions.dto';

/** How many medicines one prescription holds. A prescription longer than this is a list, not a prescription. */
export const PRESCRIPTION_ITEMS_MAX = 20;

/** One shape for every patient-side read: the same fields, so the list, one, and the app's read cannot drift apart. */
const PATIENT_PRESCRIPTION_SELECT = {
  id: true,
  diagnosisAr: true,
  notesAr: true,
  createdAt: true,
  updatedAt: true,
  shareToken: true,
  shareExpiresAt: true,
  booking: {
    select: {
      doctor: { select: { fullName: true } },
      branchService: { select: { branch: { select: { name: true, organization: { select: { name: true, type: true } } } } } },
    },
  },
  items: {
    orderBy: { position: 'asc' as const },
    select: { id: true, nameAr: true, doseAr: true, durationAr: true, instructionsAr: true, dispensedAt: true },
  },
};

/** The words a patient reads on his own prescription, and nothing else: no doctor id, no branch id, no phone. */
export type PatientPrescription = {
  id: string;
  diagnosis: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  /** «كود الصيدلي»: the code the patient shows at the pharmacy, while it is still good. Null when there is none. */
  share: { token: string; expiresAt: string } | null;
  doctorName: string | null;
  placeName: string | null;
  items: { id: string; name: string; dose: string | null; duration: string | null; instructions: string | null; dispensed: boolean }[];
};

/**
 * «الروشتة الإلكترونية»: the doctor writes it on a visit, the patient keeps it, and a pharmacist will mark what he
 * handed over.
 *
 * The rule this service holds: a prescription belongs to the booking, never to the visit note. The note is behind
 * VISIT_LOG, which is closed, and a prescription that needed one would be a screen nobody can reach. So nothing here
 * reads or writes `visitNote`, and the diagnosis on a prescription is the doctor's own line typed on this screen.
 */
@Injectable()
export class PrescriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
    private readonly bookings: BookingService,
  ) {}

  /** The switch is the door, and it is read per clinic: a clinic that has not opened it has no prescriptions at all. */
  private async assertOpen(organizationId: string | null | undefined) {
    if (!(await this.features.featureOpenForClinic(organizationId, 'PRESCRIPTIONS')))
      throw new NotFoundException({ code: 'PRESCRIPTIONS_CLOSED', message: 'Prescriptions are not enabled' });
  }

  /**
   * The booking this doctor is allowed to prescribe on: his own, and one that has happened.
   *
   * «COMPLETED» only. A prescription written on a request that was never confirmed, or on a visit the patient has not
   * attended, is a medicine nobody examined him for. Cancelled bookings are refused with the same answer as a stranger's
   * booking, because the reason is the doctor's business, not the caller's.
   */
  private async ownedCompletedBooking(userId: string, bookingId: string) {
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { userId }, select: { id: true, fullName: true } });
    if (!doctor) throw new ForbiddenException({ code: 'PRESCRIPTION_NOT_A_DOCTOR', message: 'Only a doctor writes a prescription' });
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: { id: true, doctorId: true, branchId: true, status: true, patientNameSnapshot: true, patientPhoneSnapshot: true },
    });
    if (!booking) throw new NotFoundException({ code: 'PRESCRIPTION_BOOKING_NOT_FOUND', message: 'Booking not found' });
    if (booking.doctorId !== doctor.id)
      throw new ForbiddenException({ code: 'PRESCRIPTION_NOT_YOURS', message: 'This visit is not yours' });
    if (booking.status !== 'COMPLETED')
      throw new ConflictException({
        code: 'PRESCRIPTION_AFTER_VISIT',
        message: 'A prescription is written after the visit is completed',
      });
    return { doctor, booking };
  }

  /**
   * What the doctor's screen opens with: the prescription he already wrote on this visit, or nothing.
   *
   * Reading is allowed on a visit that is not completed yet — the screen has to know whether a draft exists — but
   * writing is not.
   */
  async forDoctor(userId: string, bookingId: string) {
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!doctor) throw new ForbiddenException({ code: 'PRESCRIPTION_NOT_A_DOCTOR', message: 'Only a doctor writes a prescription' });
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: { id: true, doctorId: true, branchId: true, status: true, patientNameSnapshot: true },
    });
    if (!booking) throw new NotFoundException({ code: 'PRESCRIPTION_BOOKING_NOT_FOUND', message: 'Booking not found' });
    if (booking.doctorId !== doctor.id)
      throw new ForbiddenException({ code: 'PRESCRIPTION_NOT_YOURS', message: 'This visit is not yours' });
    const branch = await this.prisma.branch.findUnique({ where: { id: booking.branchId }, select: { organizationId: true } });
    await this.assertOpen(branch?.organizationId);
    const row = await this.prisma.prescription.findUnique({
      where: { bookingId: booking.id },
      select: {
        id: true,
        diagnosisAr: true,
        notesAr: true,
        createdAt: true,
        updatedAt: true,
        shareToken: true,
        shareExpiresAt: true,
        items: {
          orderBy: { position: 'asc' },
          select: { id: true, nameAr: true, doseAr: true, durationAr: true, instructionsAr: true, dispensedAt: true },
        },
      },
    });
    return {
      bookingId: booking.id,
      patientName: booking.patientNameSnapshot,
      editable: booking.status === 'COMPLETED',
      share:
        row?.shareToken && row.shareExpiresAt && row.shareExpiresAt > new Date()
          ? { token: row.shareToken, expiresAt: row.shareExpiresAt.toISOString() }
          : null,
      prescription: row
        ? {
            id: row.id,
            diagnosis: row.diagnosisAr,
            notes: row.notesAr,
            createdAt: row.createdAt.toISOString(),
            updatedAt: row.updatedAt.toISOString(),
            items: row.items.map((item) => ({
              id: item.id,
              name: item.nameAr,
              dose: item.doseAr,
              duration: item.durationAr,
              instructions: item.instructionsAr,
              dispensed: item.dispensedAt !== null,
            })),
          }
        : null,
    };
  }

  /**
   * Saving the prescription, whole. The screen sends every line every time, and the rows are replaced in one
   * transaction: a medicine the doctor deleted is gone, and the ones he kept keep their ids so a pharmacist's mark on
   * one of them survives a correction to the text above it.
   */
  async saveForDoctor(userId: string, bookingId: string, dto: SavePrescriptionDto) {
    const { doctor, booking } = await this.ownedCompletedBooking(userId, bookingId);
    const branch = await this.prisma.branch.findUnique({ where: { id: booking.branchId }, select: { organizationId: true } });
    await this.assertOpen(branch?.organizationId);

    const items = (dto.items ?? [])
      .map((item) => ({
        nameAr: (item.nameAr ?? '').trim().slice(0, 180),
        doseAr: (item.doseAr ?? '')?.trim().slice(0, 120) || null,
        durationAr: (item.durationAr ?? '')?.trim().slice(0, 120) || null,
        instructionsAr: (item.instructionsAr ?? '')?.trim().slice(0, 300) || null,
      }))
      .filter((item) => item.nameAr.length > 0);
    if (items.length > PRESCRIPTION_ITEMS_MAX)
      throw new BadRequestException({ code: 'PRESCRIPTION_TOO_LONG', message: 'Too many medicines on one prescription' });

    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.prescription.upsert({
        where: { bookingId: booking.id },
        create: {
          bookingId: booking.id,
          doctorId: doctor.id,
          branchId: booking.branchId,
          diagnosisAr: (dto.diagnosisAr ?? '')?.trim().slice(0, 300) || null,
          notesAr: (dto.notesAr ?? '')?.trim().slice(0, 1200) || null,
        },
        update: {
          doctorId: doctor.id,
          diagnosisAr: (dto.diagnosisAr ?? '')?.trim().slice(0, 300) || null,
          notesAr: (dto.notesAr ?? '')?.trim().slice(0, 1200) || null,
        },
        select: { id: true, shareToken: true },
      });
      // The lines are rewritten from the screen, but a line that is still there keeps its row: a pharmacist's mark is
      // attached to the row, and re-typing the same medicine must not erase it. Matching is by name, which is what the
      // doctor edits; a renamed medicine is a different medicine and starts unmarked.
      const existing = await tx.prescriptionItem.findMany({
        where: { prescriptionId: row.id },
        select: { id: true, nameAr: true, dispensedAt: true },
      });
      const kept = new Map(existing.map((line) => [line.nameAr.trim(), line]));
      const keepIds = items.map((item) => kept.get(item.nameAr)?.id).filter((id): id is string => Boolean(id));
      await tx.prescriptionItem.deleteMany({
        where: { prescriptionId: row.id, id: { notIn: keepIds.length ? keepIds : ['00000000-0000-0000-0000-000000000000'] } },
      });
      for (const [index, item] of items.entries()) {
        const id = kept.get(item.nameAr)?.id;
        if (id) await tx.prescriptionItem.update({ where: { id }, data: { ...item, position: index } });
        else await tx.prescriptionItem.create({ data: { ...item, prescriptionId: row.id, position: index } });
      }
      // «كود الصيدلي»: the doctor decides how long it lives. A new code is minted the first time he shares, and the
      // same code is kept on every later save so a QR already printed on paper does not stop working.
      if (dto.shareDays === null) {
        await tx.prescription.update({ where: { id: row.id }, data: { shareToken: null, shareExpiresAt: null } });
      } else if (dto.shareDays === 1 || dto.shareDays === 3 || dto.shareDays === 7) {
        await tx.prescription.update({
          where: { id: row.id },
          data: {
            shareToken: row.shareToken ?? randomBytes(16).toString('hex'),
            shareExpiresAt: new Date(Date.now() + dto.shareDays * 24 * 3600_000),
          },
        });
      }
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.USER,
          actorUserId: userId,
          action: 'PRESCRIPTION_SAVED',
          entityType: 'Prescription',
          entityId: row.id,
          metadata: { bookingId: booking.id, itemCount: items.length },
        },
      });
      return row;
    });
    return this.forDoctor(userId, booking.id).then((view) => ({ id: saved.id, ...view }));
  }

  /**
   * The patient's own prescriptions, newest first, and the old ones too: a prescription is his record, not a screen
   * that only shows this month. The phone on the booking is the whole permission — it is the number he confirmed, and
   * it is the same number the clinic holds.
   */
  async forPatient(userId: string): Promise<PatientPrescription[]> {
    const account = await this.prisma.patientAccount.findUnique({ where: { userId }, select: { phone: true } });
    if (!account) return [];
    const rows = await this.prisma.prescription.findMany({
      where: { booking: { patientPhoneSnapshot: account.phone } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: PATIENT_PRESCRIPTION_SELECT,
    });
    return rows.map((row) => this.toPatient(row));
  }

  /**
   * The same prescription, read by the app from the booking's management pair. The pair is checked by the booking's own
   * rule, so there is one place deciding what proves a booking; this only answers for that one visit.
   */
  async forManaged(publicReference: string, manageToken: string): Promise<{ prescription: PatientPrescription | null }> {
    const booking = await this.bookings.findPublicManaged(publicReference, manageToken);
    const branch = await this.prisma.branch.findUnique({ where: { id: booking.branchId }, select: { organizationId: true } });
    await this.assertOpen(branch?.organizationId);
    const row = await this.prisma.prescription.findUnique({
      where: { bookingId: booking.id },
      select: PATIENT_PRESCRIPTION_SELECT,
    });
    return { prescription: row ? this.toPatient(row) : null };
  }

  /** One prescription of his own. An id that is not his answers «not found», never «forbidden»: the id itself is a fact. */
  async patientOne(userId: string, prescriptionId: string): Promise<PatientPrescription> {
    const account = await this.prisma.patientAccount.findUnique({ where: { userId }, select: { phone: true } });
    if (!account) throw new NotFoundException({ code: 'PRESCRIPTION_NOT_FOUND', message: 'Prescription not found' });
    const row = await this.prisma.prescription.findFirst({
      where: { id: prescriptionId, booking: { patientPhoneSnapshot: account.phone } },
      select: PATIENT_PRESCRIPTION_SELECT,
    });
    if (!row) throw new NotFoundException({ code: 'PRESCRIPTION_NOT_FOUND', message: 'Prescription not found' });
    return this.toPatient(row);
  }

  /**
   * «كود الصيدلي»: what the pharmacist's screen reads from the code alone, with no account and no login.
   *
   * The code is the whole permission, so it is spent carefully: only the first name, the doctor, the place and the
   * medicines. No phone, no address, no diagnosis, no notes — a screenshot of a code must not carry the patient's file.
   */
  async forPharmacist(token: string) {
    const row = await this.byShareToken(token);
    return this.pharmacistView(row);
  }

  /**
   * «اتصرفت»: the pharmacist marks the medicine he actually handed over. One row at a time, and marking the same row
   * twice is not an error: the second tap answers the same prescription.
   */
  async dispense(token: string, itemId: string) {
    const row = await this.byShareToken(token);
    const item = row.items.find((line) => line.id === itemId);
    if (!item) throw new NotFoundException({ code: 'PRESCRIPTION_ITEM_NOT_FOUND', message: 'Medicine not found on this prescription' });
    if (!item.dispensedAt) {
      const now = new Date();
      await this.prisma.$transaction([
        this.prisma.prescriptionItem.update({ where: { id: item.id }, data: { dispensedAt: now } }),
        this.prisma.auditLog.create({
          data: {
            actorType: AuditActorType.SYSTEM,
            action: 'PRESCRIPTION_DISPENSED',
            entityType: 'Prescription',
            entityId: row.id,
            metadata: { itemId: item.id, medicine: item.nameAr },
          },
        }),
      ]);
    }
    return this.pharmacistView(await this.byShareToken(token));
  }

  /**
   * One prescription by its code, with the two refusals a code can meet: a code that never existed, and a code whose
   * time ran out. The second answers «gone» rather than «not found» so the pharmacist knows to ask for a new one.
   */
  private async byShareToken(token: string) {
    if (!/^[a-f0-9]{32}$/.test(token)) throw new NotFoundException({ code: 'PRESCRIPTION_NOT_FOUND', message: 'Prescription not found' });
    const row = await this.prisma.prescription.findUnique({
      where: { shareToken: token },
      select: {
        id: true,
        branchId: true,
        shareExpiresAt: true,
        booking: { select: { patientNameSnapshot: true, doctor: { select: { fullName: true } } } },
        items: {
          orderBy: { position: 'asc' },
          select: { id: true, nameAr: true, doseAr: true, durationAr: true, instructionsAr: true, dispensedAt: true },
        },
      },
    });
    if (!row) throw new NotFoundException({ code: 'PRESCRIPTION_NOT_FOUND', message: 'Prescription not found' });
    const branch = await this.prisma.branch.findUnique({ where: { id: row.branchId }, select: { organizationId: true } });
    await this.assertOpen(branch?.organizationId);
    if (!row.shareExpiresAt || row.shareExpiresAt <= new Date())
      throw new GoneException({ code: 'PRESCRIPTION_LINK_EXPIRED', message: 'This prescription code has expired' });
    return row;
  }

  private pharmacistView(row: {
    booking: { patientNameSnapshot: string; doctor: { fullName: string } | null };
    shareExpiresAt: Date | null;
    items: {
      id: string;
      nameAr: string;
      doseAr: string | null;
      durationAr: string | null;
      instructionsAr: string | null;
      dispensedAt: Date | null;
    }[];
  }) {
    return {
      firstName: row.booking.patientNameSnapshot.trim().split(/\s+/)[0] ?? '',
      doctorName: row.booking.doctor?.fullName ?? null,
      expiresAt: row.shareExpiresAt?.toISOString() ?? null,
      items: row.items.map((item) => ({
        id: item.id,
        name: item.nameAr,
        dose: item.doseAr,
        duration: item.durationAr,
        instructions: item.instructionsAr,
        dispensed: item.dispensedAt !== null,
      })),
    };
  }

  private toPatient(row: {
    id: string;
    diagnosisAr: string | null;
    notesAr: string | null;
    createdAt: Date;
    updatedAt: Date;
    shareToken: string | null;
    shareExpiresAt: Date | null;
    booking: { doctor: { fullName: string } | null; branchService: { branch: { name: string; organization: { name: string } } } };
    items: {
      id: string;
      nameAr: string;
      doseAr: string | null;
      durationAr: string | null;
      instructionsAr: string | null;
      dispensedAt: Date | null;
    }[];
  }): PatientPrescription {
    return {
      id: row.id,
      diagnosis: row.diagnosisAr,
      notes: row.notesAr,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      share:
        row.shareToken && row.shareExpiresAt && row.shareExpiresAt > new Date()
          ? { token: row.shareToken, expiresAt: row.shareExpiresAt.toISOString() }
          : null,
      doctorName: row.booking.doctor?.fullName ?? null,
      placeName: row.booking.branchService?.branch?.organization?.name ?? row.booking.branchService?.branch?.name ?? null,
      items: row.items.map((item) => ({
        id: item.id,
        name: item.nameAr,
        dose: item.doseAr,
        duration: item.durationAr,
        instructions: item.instructionsAr,
        dispensed: item.dispensedAt !== null,
      })),
    };
  }
}
