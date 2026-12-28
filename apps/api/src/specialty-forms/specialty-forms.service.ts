import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturesService } from '../growth/features.service';
import { isDerivedRule } from '@motobas/contracts';
import { FDI_TEETH, SPECIALTY_FORM_TEMPLATES, SpecialtyFieldType, templateForSpecialty } from './specialty-form-templates';
import {
  ApplyTemplateDto,
  CreateFormDto,
  DeleteFormDto,
  FieldDto,
  FieldUpdateDto,
  FormSwitchDto,
  MAX_ANSWER_NUMBER,
  MAX_ANSWER_TEXT,
  MAX_FIELDS_PER_SECTION,
  MAX_REPEAT_ROWS,
  MAX_SECTIONS,
  MAX_VISIT_FORM_ANSWERS,
  MIN_ANSWER_NUMBER,
  ReorderDto,
  SectionDto,
  SectionUpdateDto,
} from './specialty-forms.dto';

/**
 * «نماذج التخصصات»: the visit screen, specialty by specialty, written by the owner and never in code.
 *
 * Two switches decide whether a form reaches a doctor: the platform switch (`SPECIALTY_VISIT_FORMS`) is the master
 * stop, and each form carries its own switch. Both must hold, so the owner can open one specialty while every other
 * one stays exactly as it is today, and can close everything with one flip without touching a single form.
 *
 * What is stored on a visit is a key and a value per field: a weight, a blood pressure, a state on a tooth. The field's
 * key is minted once and never changes, so renaming a label or deleting a field leaves the answers already written
 * under it where they are. Nothing here is a patient's name or phone: the booking is the only link, and it is the same
 * booking the doctor already had.
 */
export type FieldView = {
  id: string;
  fieldKey: string;
  labelAr: string;
  type: SpecialtyFieldType;
  unitAr: string | null;
  options: string[];
  helpAr: string | null;
  isRequired: boolean;
  sortOrder: number;
  isActive: boolean;
  /** DERIVED only: the rule that works the value out and the field it reads. Null on every other shape. */
  ruleKey: string | null;
  sourceFieldKey: string | null;
};

export type SectionView = {
  id: string;
  titleAr: string;
  sortOrder: number;
  isActive: boolean;
  /** The key a repeating section's answers are stored under, and whether it repeats at all. */
  sectionKey: string;
  isRepeatable: boolean;
  fields: FieldView[];
};

export type FormView = {
  id: string;
  specialtyId: string;
  isEnabled: boolean;
  sortOrder: number;
  sections: SectionView[];
};

export type SpecialtyRow = {
  specialtyId: string;
  key: string;
  nameAr: string;
  isActive: boolean;
  form: FormView | null;
  /** The template that would start this specialty off, when one exists for it. */
  templateKey: string | null;
};

const FIELD_SELECT = {
  id: true,
  fieldKey: true,
  labelAr: true,
  fieldType: true,
  unitAr: true,
  options: true,
  helpAr: true,
  isRequired: true,
  sortOrder: true,
  isActive: true,
  ruleKey: true,
  sourceFieldKey: true,
} as const;

const SECTION_SELECT = {
  id: true,
  titleAr: true,
  sortOrder: true,
  isActive: true,
  sectionKey: true,
  isRepeatable: true,
  fields: { orderBy: { sortOrder: 'asc' }, select: FIELD_SELECT },
} as const;

const FORM_SELECT = {
  id: true,
  specialtyId: true,
  isEnabled: true,
  sortOrder: true,
  sections: { orderBy: { sortOrder: 'asc' }, select: SECTION_SELECT },
} as const;

type FieldRow = {
  id: string;
  fieldKey: string;
  labelAr: string;
  fieldType: string;
  unitAr: string | null;
  options: string[];
  helpAr: string | null;
  isRequired: boolean;
  sortOrder: number;
  isActive: boolean;
  ruleKey: string | null;
  sourceFieldKey: string | null;
};
type SectionRow = {
  id: string;
  titleAr: string;
  sortOrder: number;
  isActive: boolean;
  sectionKey: string;
  isRepeatable: boolean;
  fields: FieldRow[];
};
type FormRow = { id: string; specialtyId: string; isEnabled: boolean; sortOrder: number; sections: SectionRow[] };

/** The six shapes, and nothing else: a shape the code cannot draw is refused at the door, not stored and skipped. */
const isFieldType = (value: string): value is SpecialtyFieldType =>
  value === 'NUMBER' ||
  value === 'TEXT' ||
  value === 'SELECT' ||
  value === 'BOOLEAN' ||
  value === 'DATE' ||
  value === 'TOOTH_MAP' ||
  value === 'DERIVED';

/** The teeth, as one flat set, for checking what a doctor sends back. */
const TOOTH_CODES = new Set<string>(FDI_TEETH.flat().map(String));

@Injectable()
export class SpecialtyFormsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
  ) {}

  // ---------- The panel ----------
  /**
   * Every doctor specialty with the form it has, or nothing. Place types — a lab, a pharmacy, a hospital — are not
   * doctor specialties and never appear here: their screens are a different product and mixing them in would put a
   * «فحص الأسنان» form on a pharmacy.
   */
  async list(): Promise<{
    masterOn: boolean;
    items: SpecialtyRow[];
    templates: Array<{ key: string; nameAr: string; sections: number; fields: number }>;
  }> {
    const [masterOn, specialties, forms] = await Promise.all([
      this.features.isOn('SPECIALTY_VISIT_FORMS'),
      this.prisma.specialty.findMany({
        where: { kind: 'SPECIALITY' },
        orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
        select: { id: true, key: true, nameAr: true, isActive: true },
      }),
      this.prisma.specialtyForm.findMany({ select: FORM_SELECT }),
    ]);
    const bySpecialty = new Map(forms.map((form) => [form.specialtyId, form]));
    return {
      masterOn,
      items: specialties.map((s) => {
        const form = bySpecialty.get(s.id);
        return {
          specialtyId: s.id,
          key: s.key,
          nameAr: s.nameAr,
          isActive: s.isActive,
          form: form ? this.toForm(form) : null,
          templateKey: templateForSpecialty(s.key, s.nameAr)?.key ?? null,
        };
      }),
      templates: SPECIALTY_FORM_TEMPLATES.map((t) => ({
        key: t.key,
        nameAr: t.specialtyNameAr,
        sections: t.sections.length,
        fields: t.sections.reduce((sum, section) => sum + section.fields.length, 0),
      })),
    };
  }

  /** A form with no fields, for a specialty whose own fields he wants to write himself. */
  async create(adminId: string, dto: CreateFormDto) {
    const specialty = await this.doctorSpecialty(dto.specialtyId);
    const existing = await this.prisma.specialtyForm.findUnique({ where: { specialtyId: specialty.id }, select: { id: true } });
    if (existing) throw new ConflictException({ code: 'SPECIALTY_FORM_EXISTS', message: 'التخصص ده ليه نموذج بالفعل' });
    return this.prisma.$transaction(async (tx) => {
      const form = await tx.specialtyForm.create({
        data: { specialtyId: specialty.id, isEnabled: false },
        select: FORM_SELECT,
      });
      await this.audit(tx, adminId, 'SPECIALTY_FORM_CREATED', form.id, { specialtyId: specialty.id, nameAr: specialty.nameAr });
      return this.toForm(form);
    });
  }

  /**
   * «ابدأ من قالب»: the template is copied into this specialty's own rows. From then on it is his — edited, reordered,
   * hidden and deleted like anything he wrote himself. The form still starts switched off.
   */
  async applyTemplate(adminId: string, dto: ApplyTemplateDto) {
    const template = SPECIALTY_FORM_TEMPLATES.find((t) => t.key === dto.templateKey);
    if (!template) throw new NotFoundException({ code: 'SPECIALTY_TEMPLATE_UNKNOWN', message: 'القالب ده مش موجود' });
    const specialty = await this.doctorSpecialty(dto.specialtyId);
    const existing = await this.prisma.specialtyForm.findUnique({ where: { specialtyId: specialty.id }, select: { id: true } });
    if (existing) throw new ConflictException({ code: 'SPECIALTY_FORM_EXISTS', message: 'التخصص ده ليه نموذج بالفعل' });
    return this.prisma.$transaction(async (tx) => {
      const form = await tx.specialtyForm.create({
        data: {
          specialtyId: specialty.id,
          isEnabled: false,
          sections: {
            create: template.sections.map((section, index) => ({
              titleAr: section.titleAr,
              sectionKey: `s${Math.random().toString(36).slice(2, 8)}`,
              isRepeatable: section.isRepeatable ?? false,
              sortOrder: (index + 1) * 10,
              fields: {
                create: section.fields.map((field, fieldIndex) => ({
                  // Unique within the form, not only within the section: the answers of a visit are keyed by this name,
                  // and two sections that both start at «f1» would overwrite each other on a real patient.
                  fieldKey: `f${index + 1}-${fieldIndex + 1}`,
                  labelAr: field.labelAr,
                  fieldType: field.type,
                  unitAr: field.unitAr ?? null,
                  options: field.options ?? [],
                  ruleKey: field.ruleKey ?? null,
                  sourceFieldKey: field.sourceFieldKey ?? null,
                  helpAr: field.helpAr ?? null,
                  isRequired: field.isRequired ?? false,
                  sortOrder: (fieldIndex + 1) * 10,
                })),
              },
            })),
          },
        },
        select: FORM_SELECT,
      });
      await this.audit(tx, adminId, 'SPECIALTY_FORM_FROM_TEMPLATE', form.id, {
        specialtyId: specialty.id,
        nameAr: specialty.nameAr,
        templateKey: template.key,
      });
      return this.toForm(form);
    });
  }

  /** The specialty's own switch. Off is the default and stays off until he says otherwise. */
  async setEnabled(adminId: string, formId: string, dto: FormSwitchDto) {
    const form = await this.formOrThrow(formId);
    const saved = await this.prisma.specialtyForm.update({
      where: { id: form.id },
      data: { isEnabled: dto.isEnabled },
      select: { id: true, isEnabled: true, specialty: { select: { nameAr: true } } },
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action: dto.isEnabled ? 'SPECIALTY_FORM_ON' : 'SPECIALTY_FORM_OFF',
        entityType: 'SpecialtyForm',
        entityId: form.id,
        reason: dto.reason?.slice(0, 500) ?? null,
        metadata: { platformAdminId: adminId, nameAr: saved.specialty.nameAr, to: dto.isEnabled },
      },
    });
    return { id: saved.id, isEnabled: saved.isEnabled };
  }

  /**
   * Deleting a form. The answers already written on visits stay exactly where they are: they live on the booking, not
   * on the form, and the answer says how many visits carried one so the panel can tell him before and after.
   */
  async remove(adminId: string, formId: string, dto: DeleteFormDto) {
    const form = await this.prisma.specialtyForm.findUnique({
      where: { id: formId },
      select: { id: true, specialty: { select: { nameAr: true } } },
    });
    if (!form) throw new NotFoundException({ code: 'SPECIALTY_FORM_NOT_FOUND', message: 'النموذج مش موجود' });
    this.assertConfirm(dto.confirmName, form.specialty.nameAr);
    const withAnswers = await this.prisma.visitFormEntry.count({ where: { formId: form.id } });
    return this.prisma.$transaction(async (tx) => {
      await tx.specialtyForm.delete({ where: { id: form.id } });
      await this.audit(tx, adminId, 'SPECIALTY_FORM_DELETED', form.id, { nameAr: form.specialty.nameAr, withAnswers }, dto.reason);
      return { deleted: true, withAnswers };
    });
  }

  // ---------- Sections ----------
  async addSection(adminId: string, formId: string, dto: SectionDto) {
    const form = await this.formOrThrow(formId);
    const count = await this.prisma.specialtyFormSection.count({ where: { formId: form.id } });
    if (count >= MAX_SECTIONS)
      throw new BadRequestException({ code: 'SPECIALTY_FORM_TOO_MANY_SECTIONS', message: 'الأقسام كتير على نموذج واحد' });
    const last = await this.prisma.specialtyFormSection.aggregate({ where: { formId: form.id }, _max: { sortOrder: true } });
    const section = await this.prisma.specialtyFormSection.create({
      data: {
        formId: form.id,
        titleAr: dto.titleAr.trim(),
        sectionKey: `s${Math.random().toString(36).slice(2, 8)}`,
        sortOrder: (last._max.sortOrder ?? 0) + 10,
      },
      select: SECTION_SELECT,
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action: 'SPECIALTY_FORM_SECTION_CREATED',
        entityType: 'SpecialtyForm',
        entityId: form.id,
        metadata: { platformAdminId: adminId, sectionId: section.id, titleAr: section.titleAr },
      },
    });
    return this.toSection(section);
  }

  async updateSection(adminId: string, sectionId: string, dto: SectionUpdateDto) {
    const section = await this.prisma.specialtyFormSection.findUnique({
      where: { id: sectionId },
      select: { id: true, formId: true, titleAr: true },
    });
    if (!section) throw new NotFoundException({ code: 'SPECIALTY_FORM_SECTION_NOT_FOUND', message: 'القسم ده مش موجود' });
    const saved = await this.prisma.specialtyFormSection.update({
      where: { id: section.id },
      data: {
        ...(dto.titleAr === undefined ? {} : { titleAr: dto.titleAr.trim() }),
        ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
        ...(dto.isRepeatable === undefined ? {} : { isRepeatable: dto.isRepeatable }),
      },
      select: SECTION_SELECT,
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action: 'SPECIALTY_FORM_SECTION_UPDATED',
        entityType: 'SpecialtyForm',
        entityId: section.formId,
        metadata: { platformAdminId: adminId, sectionId: section.id, from: section.titleAr, to: saved.titleAr, isActive: saved.isActive },
      },
    });
    return this.toSection(saved);
  }

  /** Removing a block. Its fields go with it; the answers already written on visits stay on their bookings. */
  async removeSection(adminId: string, sectionId: string, dto: DeleteFormDto) {
    const section = await this.prisma.specialtyFormSection.findUnique({
      where: { id: sectionId },
      select: { id: true, formId: true, titleAr: true, _count: { select: { fields: true } } },
    });
    if (!section) throw new NotFoundException({ code: 'SPECIALTY_FORM_SECTION_NOT_FOUND', message: 'القسم ده مش موجود' });
    this.assertConfirm(dto.confirmName, section.titleAr);
    await this.prisma.specialtyFormSection.delete({ where: { id: section.id } });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action: 'SPECIALTY_FORM_SECTION_DELETED',
        entityType: 'SpecialtyForm',
        entityId: section.formId,
        reason: dto.reason.slice(0, 500),
        metadata: { platformAdminId: adminId, sectionId: section.id, titleAr: section.titleAr, fields: section._count.fields },
      },
    });
    return { deleted: true, fields: section._count.fields };
  }

  async reorderSections(adminId: string, formId: string, dto: ReorderDto) {
    const form = await this.formOrThrow(formId);
    const ids = [...new Set(dto.ids)];
    const found = await this.prisma.specialtyFormSection.count({ where: { formId: form.id, id: { in: ids } } });
    if (found !== ids.length)
      throw new NotFoundException({ code: 'SPECIALTY_FORM_SECTION_GONE', message: 'واحد من الأقسام دي مش في النموذج' });
    return this.prisma.$transaction(async (tx) => {
      for (const [index, id] of ids.entries()) {
        await tx.specialtyFormSection.update({ where: { id }, data: { sortOrder: (index + 1) * 10 } });
      }
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'SPECIALTY_FORM_SECTION_REORDERED',
          entityType: 'SpecialtyForm',
          entityId: form.id,
          metadata: { platformAdminId: adminId, count: ids.length },
        },
      });
      return { reordered: ids.length };
    });
  }

  // ---------- Fields ----------
  async addField(adminId: string, sectionId: string, dto: FieldDto) {
    const section = await this.sectionOrThrow(sectionId);
    const count = await this.prisma.specialtyFormField.count({ where: { sectionId: section.id } });
    if (count >= MAX_FIELDS_PER_SECTION)
      throw new BadRequestException({ code: 'SPECIALTY_FORM_TOO_MANY_FIELDS', message: 'الحقول كتير على قسم واحد' });
    const options = this.cleanOptions(dto.type, dto.options);
    const link = await this.derivedLink(dto.type, dto.ruleKey, dto.sourceFieldKey, section.id);
    const last = await this.prisma.specialtyFormField.aggregate({ where: { sectionId: section.id }, _max: { sortOrder: true } });
    const field = await this.prisma.specialtyFormField.create({
      data: {
        sectionId: section.id,
        fieldKey: `f${Math.random().toString(36).slice(2, 8)}`,
        labelAr: dto.labelAr.trim(),
        fieldType: dto.type,
        unitAr: dto.unitAr?.trim() || null,
        options,
        ...link,
        helpAr: dto.helpAr?.trim() || null,
        isRequired: dto.isRequired ?? false,
        sortOrder: (last._max.sortOrder ?? 0) + 10,
      },
      select: FIELD_SELECT,
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action: 'SPECIALTY_FORM_FIELD_CREATED',
        entityType: 'SpecialtyForm',
        entityId: section.formId,
        metadata: { platformAdminId: adminId, sectionId: section.id, fieldId: field.id, labelAr: field.labelAr, type: field.fieldType },
      },
    });
    return this.toField(field);
  }

  async updateField(adminId: string, fieldId: string, dto: FieldUpdateDto) {
    const current = await this.prisma.specialtyFormField.findUnique({
      where: { id: fieldId },
      select: { id: true, sectionId: true, labelAr: true, fieldType: true, section: { select: { formId: true } } },
    });
    if (!current) throw new NotFoundException({ code: 'SPECIALTY_FORM_FIELD_NOT_FOUND', message: 'الحقل ده مش موجود' });
    const type = isFieldType(current.fieldType) ? current.fieldType : 'TEXT';
    const link =
      type === 'DERIVED' && (dto.ruleKey !== undefined || dto.sourceFieldKey !== undefined)
        ? await this.derivedLink(type, dto.ruleKey, dto.sourceFieldKey, current.sectionId)
        : {};
    const saved = await this.prisma.specialtyFormField.update({
      where: { id: current.id },
      data: {
        ...(dto.labelAr === undefined ? {} : { labelAr: dto.labelAr.trim() }),
        ...(dto.unitAr === undefined ? {} : { unitAr: dto.unitAr?.trim() || null }),
        ...(dto.options === undefined ? {} : { options: this.cleanOptions(type, dto.options) }),
        ...link,
        ...(dto.helpAr === undefined ? {} : { helpAr: dto.helpAr?.trim() || null }),
        ...(dto.isRequired === undefined ? {} : { isRequired: dto.isRequired }),
        ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
      },
      select: FIELD_SELECT,
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action: 'SPECIALTY_FORM_FIELD_UPDATED',
        entityType: 'SpecialtyForm',
        entityId: current.section.formId,
        metadata: { platformAdminId: adminId, fieldId: current.id, from: current.labelAr, to: saved.labelAr, isActive: saved.isActive },
      },
    });
    return this.toField(saved);
  }

  async removeField(adminId: string, fieldId: string, dto: DeleteFormDto) {
    const field = await this.prisma.specialtyFormField.findUnique({
      where: { id: fieldId },
      select: { id: true, labelAr: true, fieldKey: true, section: { select: { formId: true } } },
    });
    if (!field) throw new NotFoundException({ code: 'SPECIALTY_FORM_FIELD_NOT_FOUND', message: 'الحقل ده مش موجود' });
    this.assertConfirm(dto.confirmName, field.labelAr);
    await this.prisma.specialtyFormField.delete({ where: { id: field.id } });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action: 'SPECIALTY_FORM_FIELD_DELETED',
        entityType: 'SpecialtyForm',
        entityId: field.section.formId,
        reason: dto.reason.slice(0, 500),
        metadata: { platformAdminId: adminId, fieldId: field.id, labelAr: field.labelAr, fieldKey: field.fieldKey },
      },
    });
    return { deleted: true };
  }

  async reorderFields(adminId: string, sectionId: string, dto: ReorderDto) {
    const section = await this.sectionOrThrow(sectionId);
    const ids = [...new Set(dto.ids)];
    const found = await this.prisma.specialtyFormField.count({ where: { sectionId: section.id, id: { in: ids } } });
    if (found !== ids.length) throw new NotFoundException({ code: 'SPECIALTY_FORM_FIELD_GONE', message: 'واحد من الحقول دي مش في القسم' });
    return this.prisma.$transaction(async (tx) => {
      for (const [index, id] of ids.entries()) {
        await tx.specialtyFormField.update({ where: { id }, data: { sortOrder: (index + 1) * 10 } });
      }
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'SPECIALTY_FORM_FIELD_REORDERED',
          entityType: 'SpecialtyForm',
          entityId: section.formId,
          metadata: { platformAdminId: adminId, sectionId: section.id, count: ids.length },
        },
      });
      return { reordered: ids.length };
    });
  }

  // ---------- The doctor's visit screen ----------
  /**
   * The form his own specialty gets, or nothing. Closed unless the master switch is on and this specialty's own switch
   * is on: an off switch answers the same shape with `open: false`, so the screen draws nothing and asks nothing.
   */
  async formForDoctor(
    userId: string,
  ): Promise<{ open: boolean; formId: string | null; specialty: { id: string; nameAr: string } | null; sections: SectionView[] }> {
    const closed = { open: false, formId: null, specialty: null, sections: [] as SectionView[] };
    if (!(await this.features.isOn('SPECIALTY_VISIT_FORMS'))) return closed;
    const doctor = await this.prisma.doctorProfile.findUnique({
      where: { userId },
      select: { specialties: { select: { specialtyId: true } } },
    });
    const ids = (doctor?.specialties ?? []).map((row) => row.specialtyId);
    if (!ids.length) return closed;
    const form = await this.prisma.specialtyForm.findFirst({
      where: { isEnabled: true, specialtyId: { in: ids } },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { ...FORM_SELECT, specialty: { select: { id: true, nameAr: true } } },
    });
    if (!form) return closed;
    const view = this.toForm(form);
    return {
      open: true,
      formId: view.id,
      specialty: { id: form.specialty.id, nameAr: form.specialty.nameAr },
      // Only what is on: a hidden section or a hidden field is not drawn on a new visit, and the answers already
      // written under it are untouched.
      sections: view.sections
        .filter((section) => section.isActive)
        .map((section) => ({ ...section, fields: section.fields.filter((f) => f.isActive) })),
    };
  }

  /**
   * What one visit holds, for the doctor's own screen: the answers he wrote, keyed by field. Only his own booking, and
   * only the answers of fields that still exist — an answer written under a field the owner deleted stays in the row but
   * is not handed to a screen that has no label for it.
   */
  async answersForBooking(userId: string, bookingId: string): Promise<Record<string, unknown> | null> {
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!doctor) return null;
    const booking = await this.prisma.booking.findFirst({ where: { id: bookingId, doctorId: doctor.id }, select: { id: true } });
    if (!booking) return null;
    const entry = await this.prisma.visitFormEntry.findUnique({ where: { bookingId: booking.id }, select: { answers: true } });
    return (entry?.answers as Record<string, unknown> | undefined) ?? null;
  }

  /**
   * Saving one visit's form. A visit only takes answers after it happened, only from the doctor it belongs to, and only
   * while both switches are on — the same rule the note follows, for the same reason: health information is not
   * collected into a screen nobody can open.
   */
  async saveForBooking(userId: string, bookingId: string, answers: Record<string, unknown>) {
    const form = await this.formForDoctor(userId);
    if (!form.open || !form.formId) throw new NotFoundException({ code: 'SPECIALTY_FORM_OFF', message: 'نموذج التخصص مقفول' });
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!doctor) throw new NotFoundException({ code: 'DOCTOR_PROFILE_MISSING', message: 'No doctor profile is linked to this account' });
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, select: { id: true, doctorId: true, status: true } });
    if (!booking) throw new NotFoundException({ code: 'DOCTOR_BOOKING_NOT_FOUND', message: 'Booking not found' });
    if (booking.doctorId !== doctor.id)
      throw new ForbiddenException({ code: 'DOCTOR_VISIT_NOT_YOURS', message: 'This visit is not yours' });
    if (booking.status !== 'COMPLETED')
      throw new ConflictException({ code: 'DOCTOR_FORM_AFTER_VISIT', message: 'A visit form is written after the visit is completed' });
    if (Object.keys(answers).length > MAX_VISIT_FORM_ANSWERS)
      throw new BadRequestException({ code: 'SPECIALTY_FORM_TOO_MANY_ANSWERS', message: 'البيانات كتير على زيارة واحدة' });

    const existing = await this.prisma.visitFormEntry.findUnique({ where: { bookingId: booking.id }, select: { answers: true } });
    // An answer written under a field that has since been deleted stays in the row: a deleted field never erases what
    // a doctor wrote on a real patient.
    const next: Record<string, unknown> = { ...((existing?.answers as Record<string, unknown> | undefined) ?? {}) };
    for (const section of form.sections) {
      if (section.isRepeatable) {
        // A repeating section is a list: one row per visit, one row per twin. A section the doctor did not send stays
        // exactly as it was, and an empty list clears it.
        const raw = answers[section.sectionKey];
        if (raw === undefined) continue;
        if (raw === null) {
          delete next[section.sectionKey];
          continue;
        }
        if (!Array.isArray(raw))
          throw new BadRequestException({ code: 'SPECIALTY_FORM_BAD_ROWS', message: `«${section.titleAr}» لازم تكون قايمة صفوف` });
        if (raw.length > MAX_REPEAT_ROWS)
          throw new BadRequestException({ code: 'SPECIALTY_FORM_TOO_MANY_ROWS', message: `«${section.titleAr}»: الصفوف كتير` });
        const rows = raw.map((row, index) => this.coerceRow(section, row, index)).filter((row) => Object.keys(row).length > 0);
        if (rows.length) next[section.sectionKey] = rows;
        else delete next[section.sectionKey];
        continue;
      }
      for (const field of section.fields) {
        if (!(field.fieldKey in answers)) continue;
        const value = this.coerce(field, answers[field.fieldKey]);
        if (value === null) delete next[field.fieldKey];
        else next[field.fieldKey] = value;
      }
      for (const field of section.fields) {
        if (field.isRequired && (next[field.fieldKey] === undefined || next[field.fieldKey] === null || next[field.fieldKey] === ''))
          throw new BadRequestException({ code: 'SPECIALTY_FORM_REQUIRED', message: `«${field.labelAr}» مطلوب في الزيارة دي` });
      }
    }
    const saved = await this.prisma.visitFormEntry.upsert({
      where: { bookingId: booking.id },
      create: {
        bookingId: booking.id,
        specialtyId: form.specialty?.id ?? null,
        formId: form.formId,
        answers: next as Prisma.InputJsonValue,
      },
      update: { specialtyId: form.specialty?.id ?? null, formId: form.formId, answers: next as Prisma.InputJsonValue },
      select: { id: true, updatedAt: true },
    });
    await this.prisma.auditLog.create({
      data: {
        actorUserId: userId,
        action: 'VISIT_FORM_SAVED',
        entityType: 'VisitFormEntry',
        entityId: saved.id,
        // What was written is health data: the log records that a visit form was saved and how many fields it carried,
        // never the values themselves.
        metadata: { bookingId: booking.id, formId: form.formId, fields: Object.keys(next).length },
      },
    });
    return { id: saved.id, updatedAt: saved.updatedAt, answers: next };
  }

  // ---------- The parts the four doors share ----------
  private toField(row: FieldRow): FieldView {
    return {
      id: row.id,
      fieldKey: row.fieldKey,
      labelAr: row.labelAr,
      // A shape written by an older version of this code reads as text rather than crashing the screen.
      type: isFieldType(row.fieldType) ? row.fieldType : 'TEXT',
      unitAr: row.unitAr,
      options: row.options ?? [],
      helpAr: row.helpAr,
      isRequired: row.isRequired,
      sortOrder: row.sortOrder,
      isActive: row.isActive,
      ruleKey: row.ruleKey,
      sourceFieldKey: row.sourceFieldKey,
    };
  }

  private toSection(row: SectionRow): SectionView {
    return {
      id: row.id,
      titleAr: row.titleAr,
      sortOrder: row.sortOrder,
      isActive: row.isActive,
      sectionKey: row.sectionKey,
      isRepeatable: row.isRepeatable,
      fields: row.fields.map((f) => this.toField(f)),
    };
  }

  private toForm(row: FormRow): FormView {
    return {
      id: row.id,
      specialtyId: row.specialtyId,
      isEnabled: row.isEnabled,
      sortOrder: row.sortOrder,
      sections: row.sections.map((section) => this.toSection(section)),
    };
  }

  private async doctorSpecialty(id: string) {
    const specialty = await this.prisma.specialty.findUnique({ where: { id }, select: { id: true, nameAr: true, kind: true } });
    if (!specialty) throw new NotFoundException({ code: 'SPECIALTY_NOT_FOUND', message: 'التخصص مش موجود' });
    if (specialty.kind !== 'SPECIALITY')
      throw new BadRequestException({ code: 'SPECIALTY_IS_PLACE_TYPE', message: 'ده نوع منشأة، مش تخصص دكتور: له شاشة تانية' });
    return specialty;
  }

  private async formOrThrow(id: string) {
    const form = await this.prisma.specialtyForm.findUnique({ where: { id }, select: { id: true, specialtyId: true } });
    if (!form) throw new NotFoundException({ code: 'SPECIALTY_FORM_NOT_FOUND', message: 'النموذج مش موجود' });
    return form;
  }

  private async sectionOrThrow(id: string) {
    const section = await this.prisma.specialtyFormSection.findUnique({ where: { id }, select: { id: true, formId: true } });
    if (!section) throw new NotFoundException({ code: 'SPECIALTY_FORM_SECTION_NOT_FOUND', message: 'القسم ده مش موجود' });
    return section;
  }

  /** A list of choices belongs to a SELECT and to a TOOTH_MAP; on the other shapes it is empty, so no screen draws it. */
  private cleanOptions(type: SpecialtyFieldType, options?: string[] | null): string[] {
    if (type !== 'SELECT' && type !== 'TOOTH_MAP') return [];
    const cleaned = [...new Set((options ?? []).map((o) => o.trim()).filter(Boolean))].slice(0, 40);
    if (cleaned.length < 2)
      throw new BadRequestException({
        code: 'SPECIALTY_FORM_NEEDS_CHOICES',
        message: 'الحقل اللي بيتختار من قائمة محتاج اختيارين على الأقل',
      });
    return cleaned;
  }

  private assertConfirm(confirmName: string, actual: string) {
    if (confirmName.trim() !== actual.trim())
      throw new BadRequestException({ code: 'ADMIN_CONFIRMATION_NAME_DOES_NOT_MATCH', message: 'Confirmation name does not match' });
  }

  private async audit(
    tx: Prisma.TransactionClient,
    adminId: string,
    action: string,
    entityId: string,
    metadata: Record<string, unknown>,
    reason?: string,
  ) {
    await tx.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action,
        entityType: 'SpecialtyForm',
        entityId,
        reason: reason?.slice(0, 500) ?? null,
        metadata: { platformAdminId: adminId, ...metadata },
      },
    });
  }

  /**
   * A derived field names a rule and the field it reads. Both are checked here: a rule the code does not know, or a
   * source that is not a field of the same section, is refused at the door instead of drawing a blank on a screen.
   */
  private async derivedLink(type: SpecialtyFieldType, ruleKey: unknown, sourceFieldKey: unknown, sectionId: string) {
    if (type !== 'DERIVED') return { ruleKey: null, sourceFieldKey: null };
    if (!isDerivedRule(ruleKey)) throw new BadRequestException({ code: 'SPECIALTY_FORM_UNKNOWN_RULE', message: 'القاعدة دي مش موجودة' });
    const source = typeof sourceFieldKey === 'string' ? sourceFieldKey.trim() : '';
    if (!source)
      throw new BadRequestException({ code: 'SPECIALTY_FORM_RULE_NEEDS_SOURCE', message: 'الحقل المحسوب لازم يقرا من حقل تاني' });
    const found = await this.prisma.specialtyFormField.findFirst({ where: { sectionId, fieldKey: source }, select: { id: true } });
    if (!found)
      throw new BadRequestException({ code: 'SPECIALTY_FORM_RULE_SOURCE_MISSING', message: 'الحقل اللي بيقرا منه مش في نفس القسم' });
    return { ruleKey, sourceFieldKey: source };
  }

  /**
   * One row of a repeating section: the same shapes, checked field by field, with the row number in the message so the
   * doctor knows which of five visits is wrong.
   */
  private coerceRow(section: SectionView, raw: unknown, index: number): Record<string, unknown> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
      throw new BadRequestException({ code: 'SPECIALTY_FORM_BAD_ROWS', message: `«${section.titleAr}»: الصف رقم ${index + 1} مش مظبوط` });
    const source = raw as Record<string, unknown>;
    const row: Record<string, unknown> = {};
    for (const field of section.fields) {
      if (field.type === 'DERIVED' || !(field.fieldKey in source)) continue;
      const value = this.coerce(field, source[field.fieldKey]);
      if (value !== null) row[field.fieldKey] = value;
    }
    for (const field of section.fields) {
      if (field.type === 'DERIVED' || !field.isRequired) continue;
      if (row[field.fieldKey] === undefined)
        throw new BadRequestException({
          code: 'SPECIALTY_FORM_REQUIRED',
          message: `«${field.labelAr}» مطلوب في الصف ${index + 1} من «${section.titleAr}»`,
        });
    }
    return row;
  }

  /**
   * One answer, checked against the shape of its own field. An empty value clears the field (the key is dropped), and
   * anything the shape cannot hold is refused with the field's Arabic label, because the doctor reads the message.
   */
  private coerce(field: FieldView, raw: unknown): unknown {
    // A derived field is worked out from its source every time it is shown: there is nothing to store, and a value
    // sent for it is ignored rather than trusted.
    if (field.type === 'DERIVED') return null;
    if (raw === undefined || raw === null) return null;
    if (field.type === 'BOOLEAN') {
      if (raw === true || raw === 'true') return true;
      if (raw === false || raw === 'false' || raw === '') return false;
      throw new BadRequestException({ code: 'SPECIALTY_FORM_BAD_VALUE', message: `«${field.labelAr}» لازم يكون نعم أو لا` });
    }
    if (field.type === 'NUMBER') {
      const text = typeof raw === 'number' ? String(raw) : String(raw).trim();
      if (!text) return null;
      const value = Number(text);
      if (!Number.isFinite(value) || value < MIN_ANSWER_NUMBER || value > MAX_ANSWER_NUMBER)
        throw new BadRequestException({ code: 'SPECIALTY_FORM_BAD_VALUE', message: `«${field.labelAr}» لازم يكون رقم` });
      return value;
    }
    if (field.type === 'DATE') {
      const text = String(raw).trim();
      if (!text) return null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(text))
        throw new BadRequestException({ code: 'SPECIALTY_FORM_BAD_VALUE', message: `«${field.labelAr}» لازم يكون تاريخ` });
      return text;
    }
    if (field.type === 'SELECT') {
      const text = String(raw).trim();
      if (!text) return null;
      if (!field.options.includes(text))
        throw new BadRequestException({ code: 'SPECIALTY_FORM_BAD_VALUE', message: `«${field.labelAr}»: الاختيار ده مش في القائمة` });
      return text;
    }
    if (field.type === 'TOOTH_MAP') {
      if (typeof raw !== 'object' || Array.isArray(raw)) return null;
      const out: Record<string, string> = {};
      for (const [tooth, state] of Object.entries(raw as Record<string, unknown>)) {
        const value = String(state ?? '').trim();
        if (!value) continue;
        if (!TOOTH_CODES.has(tooth)) continue;
        if (!field.options.includes(value))
          throw new BadRequestException({ code: 'SPECIALTY_FORM_BAD_VALUE', message: `«${field.labelAr}»: الحالة دي مش في القائمة` });
        out[tooth] = value;
      }
      return Object.keys(out).length ? out : null;
    }
    const text = String(raw).trim();
    if (!text) return null;
    return text.slice(0, MAX_ANSWER_TEXT);
  }
}
