import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditActorType } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturesService } from '../growth/features.service';
import { BookingService } from '../booking/booking.service';
import { SavePrescriptionDto } from './prescriptions.dto';

/** How many medicines one prescription holds. A prescription longer than this is a list, not a prescription. */
export const PRESCRIPTION_ITEMS_MAX = 20;

/** The words a patient reads on his own prescription, and nothing else: no doctor id, no branch id, no phone. */
export type PatientPrescription = {
  id: string;
  diagnosis: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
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
        select: { id: true },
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
      select: {
        id: true,
        diagnosisAr: true,
        notesAr: true,
        createdAt: true,
        updatedAt: true,
        booking: {
          select: {
            doctor: { select: { fullName: true } },
            branchService: { select: { branch: { select: { name: true, organization: { select: { name: true, type: true } } } } } },
          },
        },
        items: {
          orderBy: { position: 'asc' },
          select: { id: true, nameAr: true, doseAr: true, durationAr: true, instructionsAr: true, dispensedAt: true },
        },
      },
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
      select: {
        id: true,
        diagnosisAr: true,
        notesAr: true,
        createdAt: true,
        updatedAt: true,
        booking: {
          select: {
            doctor: { select: { fullName: true } },
            branchService: { select: { branch: { select: { name: true, organization: { select: { name: true, type: true } } } } } },
          },
        },
        items: {
          orderBy: { position: 'asc' },
          select: { id: true, nameAr: true, doseAr: true, durationAr: true, instructionsAr: true, dispensedAt: true },
        },
      },
    });
    return { prescription: row ? this.toPatient(row) : null };
  }

  /** One prescription of his own. An id that is not his answers «not found», never «forbidden»: the id itself is a fact. */
  async patientOne(userId: string, prescriptionId: string): Promise<PatientPrescription> {
    const account = await this.prisma.patientAccount.findUnique({ where: { userId }, select: { phone: true } });
    if (!account) throw new NotFoundException({ code: 'PRESCRIPTION_NOT_FOUND', message: 'Prescription not found' });
    const row = await this.prisma.prescription.findFirst({
      where: { id: prescriptionId, booking: { patientPhoneSnapshot: account.phone } },
      select: {
        id: true,
        diagnosisAr: true,
        notesAr: true,
        createdAt: true,
        updatedAt: true,
        booking: {
          select: {
            doctor: { select: { fullName: true } },
            branchService: { select: { branch: { select: { name: true, organization: { select: { name: true, type: true } } } } } },
          },
        },
        items: {
          orderBy: { position: 'asc' },
          select: { id: true, nameAr: true, doseAr: true, durationAr: true, instructionsAr: true, dispensedAt: true },
        },
      },
    });
    if (!row) throw new NotFoundException({ code: 'PRESCRIPTION_NOT_FOUND', message: 'Prescription not found' });
    return this.toPatient(row);
  }

  private toPatient(row: {
    id: string;
    diagnosisAr: string | null;
    notesAr: string | null;
    createdAt: Date;
    updatedAt: Date;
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
