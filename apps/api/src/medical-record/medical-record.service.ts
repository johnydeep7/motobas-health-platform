import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AuditActorType } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturesService } from '../growth/features.service';
import { ERASED_NAME } from '../booking/booking.service';
import { MEDICAL_RECORD_WINDOW_DAYS, medicalRecordAccess } from './medical-record-access';
import type { DeleteDto } from '../platform-admin/dto/manage.dto';
import type { CreateMedicalFieldDto, UpdateMedicalFieldDto } from './medical-record.dto';

/**
 * «الملف الطبي»: the patient's own medical file.
 *
 * The rule the whole file keeps, and the reason it is written this way:
 *
 *  - The file belongs to the patient. It is filled by the patient, from their own account, and it can be empty — no
 *    field is required, and an empty file is a valid one.
 *  - A doctor reads it only through a booking of his own, for the number on that booking, and only after a clinic has
 *    confirmed that number with the patient standing in front of it. Without that confirmation the file belongs to
 *    whoever typed the number, and handing it to a doctor would let a stranger's entries reach somebody else's visit.
 *  - Reception reads nothing here. The desk's whole job is a booking and a time, and it has no endpoint in this file.
 *  - The owner writes the questions and never sees an answer: the panel manages fields, and no route here returns a
 *    patient's values to the panel.
 *  - Reading is logged. A doctor's read writes one audit row naming the booking, so "who opened this file" has an
 *    answer later.
 *
 * The questions live in `medical_record_fields`, written from the panel, and the answers in
 * `patient_medical_record_values`, keyed by the question's permanent key. Hiding a question keeps the answers already
 * written under it and stops asking it; deleting it leaves those answers in place, unread, rather than destroying what
 * a person wrote about their own health.
 */
export const MEDICAL_FIELD_TYPES = ['TEXT', 'LONG_TEXT', 'SELECT', 'DATE'] as const;
export type MedicalFieldType = (typeof MEDICAL_FIELD_TYPES)[number];

/** How long one answer may be, by the shape of its question. A file is a few lines, not an essay. */
const VALUE_LIMIT: Record<MedicalFieldType, number> = { TEXT: 200, LONG_TEXT: 1000, SELECT: 60, DATE: 10 };

/** Ceilings on the panel's own list and on one save, so neither a mistake nor a script can make a screen unusable. */
export const MAX_MEDICAL_FIELDS = 40;
export const MAX_MEDICAL_VALUES = 60;

type FieldRow = { fieldKey: string; labelAr: string; fieldType: string; options: string[]; helpAr: string | null };

@Injectable()
export class MedicalRecordService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
  ) {}

  /**
   * The file exists only while the owner has opened it. Both keys are asked: the account key, because the file lives
   * inside a patient account, and the file's own key, because collecting health data is a separate decision from
   * letting a patient read their visits.
   */
  private async requireOpen(): Promise<void> {
    const [account, record] = await Promise.all([this.features.isOn('PATIENT_ACCOUNT'), this.features.isOn('PATIENT_MEDICAL_RECORD')]);
    if (!account || !record) throw new NotFoundException({ code: 'MEDICAL_RECORD_OFF', message: 'The medical record is not enabled' });
  }

  // ---------- The patient's own file ----------

  /** What the patient's page draws: the owner's active questions, in his order, and this patient's own answers. */
  async patientRecord(userId: string) {
    await this.requireOpen();
    const account = await this.prisma.patientAccount.findUnique({
      where: { userId },
      select: { id: true, verifiedAt: true },
    });
    if (!account) throw new NotFoundException({ code: 'PATIENT_NOT_FOUND', message: 'Patient account not found' });
    const [fields, rows] = await Promise.all([
      this.activeFields(),
      this.prisma.patientMedicalRecordValue.findMany({
        where: { accountId: account.id },
        select: { fieldKey: true, valueAr: true, updatedAt: true },
      }),
    ]);
    const values: Record<string, string> = {};
    let updatedAt: Date | null = null;
    for (const row of rows) {
      values[row.fieldKey] = row.valueAr;
      if (!updatedAt || row.updatedAt > updatedAt) updatedAt = row.updatedAt;
    }
    return {
      enabled: true,
      // A file can be filled before the number is confirmed; it reaches a doctor only after the confirmation.
      verified: !!account.verifiedAt,
      fields: fields.map((field) => this.toField(field)),
      values,
      filled: Object.keys(values).length,
      updatedAt: updatedAt ? updatedAt.toISOString() : null,
    };
  }

  /**
   * Saving the patient's own answers. Only the keys the patient's page sent are touched: a question the owner hid or
   * deleted while the page was open is ignored rather than refused, so a slow save never loses what was typed into the
   * other fields. An empty answer clears that one field and leaves the rest alone.
   */
  async savePatientRecord(userId: string, input: { values?: Record<string, unknown> }) {
    await this.requireOpen();
    const account = await this.prisma.patientAccount.findUnique({ where: { userId }, select: { id: true } });
    if (!account) throw new NotFoundException({ code: 'PATIENT_NOT_FOUND', message: 'Patient account not found' });
    const entries = Object.entries(input?.values ?? {});
    if (entries.length > MAX_MEDICAL_VALUES)
      throw new BadRequestException({ code: 'MEDICAL_RECORD_TOO_MANY_VALUES', message: 'Too many fields in one save' });
    const fields = await this.activeFields();
    const byKey = new Map(fields.map((field) => [field.fieldKey, field]));
    const accepted: { fieldKey: string; value: string | null }[] = [];
    for (const [key, raw] of entries) {
      const field = byKey.get(key);
      if (!field) continue;
      accepted.push({ fieldKey: key, value: this.readValue(field, raw) });
    }
    if (accepted.length === 0) return this.patientRecord(userId);
    await this.prisma.$transaction(async (tx) => {
      for (const entry of accepted) {
        if (entry.value === null) {
          await tx.patientMedicalRecordValue.deleteMany({ where: { accountId: account.id, fieldKey: entry.fieldKey } });
        } else {
          await tx.patientMedicalRecordValue.upsert({
            where: { accountId_fieldKey: { accountId: account.id, fieldKey: entry.fieldKey } },
            create: { accountId: account.id, fieldKey: entry.fieldKey, valueAr: entry.value },
            update: { valueAr: entry.value },
          });
        }
      }
      // The log says which questions changed and how many are filled now, never what they say: the audit log is read
      // in the panel, and a medical answer must not land there.
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: 'MEDICAL_RECORD_SAVED',
          entityType: 'PatientAccount',
          entityId: account.id,
          metadata: { fields: accepted.map((entry) => entry.fieldKey), cleared: accepted.filter((e) => e.value === null).length },
        },
      });
    });
    return this.patientRecord(userId);
  }

  // ---------- The doctor's read ----------

  /**
   * One visit's patient, as his own doctor sees him: the file, if the patient has one and a clinic has confirmed the
   * number. The booking is the whole permission: a doctor who has no booking with this patient has no route here.
   */
  async doctorRecord(userId: string, bookingId: string) {
    await this.requireOpen();
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!doctor) throw new ForbiddenException({ code: 'DOCTOR_PROFILE_MISSING', message: 'No doctor profile is linked to this account' });
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, doctorId: doctor.id },
      select: {
        id: true,
        branchId: true,
        status: true,
        patientNameSnapshot: true,
        patientPhoneSnapshot: true,
        confirmedStartAt: true,
        preferredStartAt: true,
        createdAt: true,
        branchService: { select: { branch: { select: { organizationId: true } } } },
      },
    });
    // Somebody else's visit is answered exactly like a visit that does not exist: the id space is not a way to probe.
    if (!booking) {
      await this.refuse(userId, bookingId, null, 'NOT_YOURS');
      throw new NotFoundException({ code: 'MEDICAL_RECORD_VISIT_NOT_YOURS', message: 'This visit is not yours' });
    }
    // Still working there is part of the permission. A doctor profile outlives the membership it came with, so the
    // booking alone would let a person whose access was taken away read on, from a session opened before the change or
    // from a fresh sign-in: the clinic that owns the visit must still have him on its team, on this branch or clinic-wide.
    const stillOnTeam = await this.prisma.organizationMembership.findFirst({
      where: {
        userId,
        organizationId: booking.branchService.branch.organizationId,
        status: 'ACTIVE',
        OR: [{ branchId: null }, { branchId: booking.branchId }],
      },
      select: { id: true },
    });
    if (!stillOnTeam) {
      await this.refuse(userId, booking.id, booking.branchId, 'MEMBERSHIP_REVOKED');
      throw new ForbiddenException({ code: 'DOCTOR_MEMBERSHIP_REVOKED', message: 'Your access to this clinic has ended' });
    }
    if (booking.patientNameSnapshot === ERASED_NAME)
      return { available: false, reason: 'ERASED', patientName: null, fields: [], values: {}, filled: 0, updatedAt: null };
    // The visit itself is the permission, and this is what a visit has to be: one that was confirmed to happen, still
    // inside the window. A request, a cancellation and a no-show are refused with a code the screen can explain, and
    // the refusal is written down with its reason and nothing else.
    const access = medicalRecordAccess({
      status: booking.status,
      erased: false,
      confirmedStartAt: booking.confirmedStartAt,
      preferredStartAt: booking.preferredStartAt,
      createdAt: booking.createdAt,
    });
    if (!access.open) {
      await this.refuse(userId, booking.id, booking.branchId, access.reason ?? 'NOT_OPEN');
      throw new ForbiddenException(
        access.reason === 'WINDOW_CLOSED'
          ? { code: 'MEDICAL_RECORD_WINDOW_CLOSED', message: `The file closes ${MEDICAL_RECORD_WINDOW_DAYS} days after the visit` }
          : { code: 'MEDICAL_RECORD_VISIT_NOT_CONFIRMED', message: 'The file opens from a confirmed visit only' },
      );
    }
    const account = await this.prisma.patientAccount.findUnique({
      where: { phone: booking.patientPhoneSnapshot },
      select: { id: true, verifiedAt: true },
    });
    if (!account) return this.unavailable(booking.patientNameSnapshot, 'NO_FILE');
    if (!account.verifiedAt) {
      await this.refuse(userId, booking.id, booking.branchId, 'NOT_CONFIRMED');
      return this.unavailable(booking.patientNameSnapshot, 'NOT_CONFIRMED');
    }
    const [fields, rows] = await Promise.all([
      this.activeFields(),
      this.prisma.patientMedicalRecordValue.findMany({
        where: { accountId: account.id },
        select: { fieldKey: true, valueAr: true, updatedAt: true },
      }),
    ]);
    const values: Record<string, string> = {};
    let updatedAt: Date | null = null;
    for (const row of rows) {
      values[row.fieldKey] = row.valueAr;
      if (!updatedAt || row.updatedAt > updatedAt) updatedAt = row.updatedAt;
    }
    await this.prisma.auditLog.create({
      data: {
        actorUserId: userId,
        action: 'MEDICAL_RECORD_READ_BY_DOCTOR',
        entityType: 'PatientAccount',
        entityId: account.id,
        metadata: { bookingId: booking.id, branchId: booking.branchId, filled: Object.keys(values).length },
      },
    });
    return {
      available: true,
      reason: null,
      patientName: booking.patientNameSnapshot,
      fields: fields.map((field) => this.toField(field)),
      values,
      filled: Object.keys(values).length,
      updatedAt: updatedAt ? updatedAt.toISOString() : null,
    };
  }

  /**
   * A refused open, written down: who asked, which visit, which branch, when, and why. Never an answer and never the
   * patient's name: the log has to say who tried, not what was inside the file.
   */
  private async refuse(userId: string, bookingId: string, branchId: string | null, reason: string) {
    await this.prisma.auditLog.create({
      data: {
        actorUserId: userId,
        action: 'MEDICAL_RECORD_READ_REFUSED',
        entityType: 'Booking',
        entityId: bookingId,
        metadata: { bookingId, branchId, reason },
      },
    });
  }

  /** The answer when there is nothing to read, with the one word the screen needs to say why. */
  private unavailable(patientName: string, reason: 'NO_FILE' | 'NOT_CONFIRMED') {
    return { available: false, reason, patientName, fields: [], values: {}, filled: 0, updatedAt: null };
  }

  // ---------- The owner's questions ----------

  /** Every question, hidden ones included, with how many patients answered it. No answer is ever returned here. */
  async listFields() {
    const [fields, counts, distinct] = await Promise.all([
      this.prisma.medicalRecordField.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.patientMedicalRecordValue.groupBy({ by: ['fieldKey'], _count: { _all: true } }),
      this.prisma.$queryRaw<{ n: bigint }[]>`SELECT count(DISTINCT account_id) AS n FROM patient_medical_record_values`,
    ]);
    const answered = new Map(counts.map((row) => [row.fieldKey, row._count._all]));
    return {
      fields: fields.map((field) => ({
        id: field.id,
        key: field.fieldKey,
        labelAr: field.labelAr,
        fieldType: field.fieldType,
        options: field.options,
        helpAr: field.helpAr,
        sortOrder: field.sortOrder,
        isActive: field.isActive,
        answered: answered.get(field.fieldKey) ?? 0,
      })),
      patients: Number(distinct[0]?.n ?? 0),
      fieldTypes: MEDICAL_FIELD_TYPES,
    };
  }

  async createField(adminId: string, dto: CreateMedicalFieldDto) {
    const count = await this.prisma.medicalRecordField.count();
    if (count >= MAX_MEDICAL_FIELDS)
      throw new BadRequestException({ code: 'MEDICAL_RECORD_FIELD_LIMIT', message: 'Too many medical record fields' });
    const labelAr = this.label(dto.labelAr);
    const fieldType = this.fieldType(dto.fieldType);
    const options = this.options(fieldType, dto.options);
    const helpAr = dto.helpAr?.trim().slice(0, 300) || null;
    const last = await this.prisma.medicalRecordField.findFirst({ orderBy: { sortOrder: 'desc' }, select: { sortOrder: true } });
    const field = await this.prisma.medicalRecordField.create({
      data: { fieldKey: await this.mintKey(), labelAr, fieldType, options, helpAr, sortOrder: (last?.sortOrder ?? 0) + 10 },
      select: { id: true, fieldKey: true },
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action: 'MEDICAL_RECORD_FIELD_CREATED',
        entityType: 'MedicalRecordField',
        entityId: field.id,
        metadata: { platformAdminId: adminId, labelAr, fieldType },
      },
    });
    return this.listFields();
  }

  /**
   * Changing a question. The label, the shape, the choices, the help line and the switch are all his; the key is not,
   * because it is what the answers are filed under. Turning a question into a different shape keeps the answers already
   * written under it, and the patient's page shows a stored answer its new choices no longer contain rather than
   * dropping it on the next save.
   */
  async updateField(adminId: string, id: string, dto: UpdateMedicalFieldDto) {
    const field = await this.prisma.medicalRecordField.findUnique({ where: { id } });
    if (!field) throw new NotFoundException({ code: 'MEDICAL_RECORD_FIELD_NOT_FOUND', message: 'Field not found' });
    const data: { labelAr?: string; fieldType?: string; options?: string[]; helpAr?: string | null; isActive?: boolean } = {};
    if (dto.labelAr !== undefined) data.labelAr = this.label(dto.labelAr);
    const nextType = dto.fieldType !== undefined ? this.fieldType(dto.fieldType) : (field.fieldType as MedicalFieldType);
    if (dto.fieldType !== undefined) data.fieldType = nextType;
    if (dto.options !== undefined || dto.fieldType !== undefined) data.options = this.options(nextType, dto.options ?? field.options);
    if (dto.helpAr !== undefined) data.helpAr = dto.helpAr?.trim().slice(0, 300) || null;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (Object.keys(data).length === 0) throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Nothing to update' });
    await this.prisma.medicalRecordField.update({ where: { id }, data });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action: 'MEDICAL_RECORD_FIELD_UPDATED',
        entityType: 'MedicalRecordField',
        entityId: id,
        metadata: { platformAdminId: adminId, fields: Object.keys(data), labelAr: data.labelAr ?? field.labelAr },
      },
    });
    return this.listFields();
  }

  /** The whole order at once, so two moves in a row cannot leave two questions on the same position. */
  async reorderFields(adminId: string, ids: string[]) {
    const existing = await this.prisma.medicalRecordField.findMany({ select: { id: true } });
    const known = new Set(existing.map((row) => row.id));
    const ordered = ids.filter((id) => known.has(id));
    await this.prisma.$transaction([
      ...ordered.map((id, index) => this.prisma.medicalRecordField.update({ where: { id }, data: { sortOrder: (index + 1) * 10 } })),
      this.prisma.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'MEDICAL_RECORD_FIELDS_REORDERED',
          entityType: 'MedicalRecordField',
          entityId: ordered[0] ?? 'none',
          metadata: { platformAdminId: adminId, count: ordered.length },
        },
      }),
    ]);
    return this.listFields();
  }

  /**
   * Taking a question away. The answers stay in the table with nothing drawing them: deleting what a patient wrote about
   * their health is a separate, deliberate act, and this button is about the form, not about their file. The panel is
   * told how many answers that leaves unread.
   */
  async deleteField(adminId: string, id: string, dto: DeleteDto) {
    const field = await this.prisma.medicalRecordField.findUnique({ where: { id }, select: { id: true, labelAr: true, fieldKey: true } });
    if (!field) throw new NotFoundException({ code: 'MEDICAL_RECORD_FIELD_NOT_FOUND', message: 'Field not found' });
    if (dto.confirmName.trim() !== field.labelAr.trim())
      throw new BadRequestException({ code: 'ADMIN_CONFIRMATION_NAME_DOES_NOT_MATCH', message: 'Confirmation name does not match' });
    const kept = await this.prisma.patientMedicalRecordValue.count({ where: { fieldKey: field.fieldKey } });
    await this.prisma.$transaction(async (tx) => {
      await tx.medicalRecordField.delete({ where: { id } });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'MEDICAL_RECORD_FIELD_DELETED',
          entityType: 'MedicalRecordField',
          entityId: id,
          reason: dto.reason.slice(0, 500),
          metadata: { platformAdminId: adminId, labelAr: field.labelAr, keptAnswers: kept },
        },
      });
    });
    return { ...(await this.listFields()), keptAnswers: kept };
  }

  // ---------- Shared ----------

  private activeFields(): Promise<FieldRow[]> {
    return this.prisma.medicalRecordField.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { fieldKey: true, labelAr: true, fieldType: true, options: true, helpAr: true },
    });
  }

  /** What a screen draws for one question: its wording and shape, and never the row's id or its place in the table. */
  private toField(field: FieldRow) {
    return { key: field.fieldKey, labelAr: field.labelAr, fieldType: field.fieldType, options: field.options, helpAr: field.helpAr };
  }

  /**
   * One answer, checked against the shape of its question. Empty means "clear this one", which is the only way a field
   * goes back to unread — the file has no required question, so an empty file is a normal state.
   */
  private readValue(field: FieldRow, raw: unknown): string | null {
    if (raw === null || raw === undefined) return null;
    if (typeof raw !== 'string')
      throw new BadRequestException({ code: 'MEDICAL_RECORD_INVALID_VALUE', message: 'A medical record answer must be text' });
    const value = raw.trim();
    if (!value) return null;
    const type = this.asType(field.fieldType);
    if (value.length > VALUE_LIMIT[type])
      throw new BadRequestException({ code: 'MEDICAL_RECORD_VALUE_TOO_LONG', message: 'This answer is too long' });
    if (type === 'SELECT' && !field.options.includes(value))
      throw new BadRequestException({ code: 'MEDICAL_RECORD_INVALID_VALUE', message: 'This choice is not on the list' });
    if (type === 'DATE' && !this.isDate(value))
      throw new BadRequestException({ code: 'MEDICAL_RECORD_INVALID_VALUE', message: 'This date is not a real date' });
    return value;
  }

  /** A real calendar day, not only a shape: 2026-02-31 is refused the same way 31/2/2026 would be. */
  private isDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return false;
    const year = Number(value.slice(0, 4));
    return year >= 1900 && year <= 2100;
  }

  private asType(value: string): MedicalFieldType {
    return (MEDICAL_FIELD_TYPES as readonly string[]).includes(value) ? (value as MedicalFieldType) : 'TEXT';
  }

  private fieldType(value: string): MedicalFieldType {
    if (!(MEDICAL_FIELD_TYPES as readonly string[]).includes(value))
      throw new BadRequestException({ code: 'MEDICAL_RECORD_INVALID_FIELD_TYPE', message: 'Unknown field type' });
    return value as MedicalFieldType;
  }

  private label(value: string): string {
    const label = (value ?? '').trim();
    if (label.length < 2 || label.length > 120)
      throw new BadRequestException({ code: 'MEDICAL_RECORD_INVALID_LABEL', message: 'A field needs a label of 2 to 120 letters' });
    return label;
  }

  /** A list to pick from needs at least two choices; every other shape carries none. */
  private options(type: MedicalFieldType, raw: string[] | undefined): string[] {
    if (type !== 'SELECT') return [];
    const list = [...new Set((raw ?? []).map((option) => option.trim()).filter(Boolean))];
    if (list.length < 2 || list.length > 40 || list.some((option) => option.length > 60))
      throw new BadRequestException({ code: 'MEDICAL_RECORD_INVALID_OPTIONS', message: 'A list needs 2 to 40 choices' });
    return list;
  }

  /** A permanent key for a question, minted here and never shown. Twelve hex characters after the letter. */
  private async mintKey(): Promise<string> {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const key = `m${randomBytes(6).toString('hex')}`;
      const taken = await this.prisma.medicalRecordField.findUnique({ where: { fieldKey: key }, select: { id: true } });
      if (!taken) return key;
    }
    throw new BadRequestException({ code: 'MEDICAL_RECORD_KEY_MINT_FAILED', message: 'Could not create a field key' });
  }
}
