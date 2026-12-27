import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturesService } from '../growth/features.service';

/**
 * «وحدات العيادة»: the extra screens a clinic gets because of what it does — a dental clinic counts its consumables and
 * the money on each case, a physiotherapy clinic runs treatment plans and packages.
 *
 * Two switches decide whether a module is open, and both must hold: the platform switch (`MODULE_DENTAL`,
 * `MODULE_PHYSIO`) is the emergency stop and the thing the owner flips first, and the clinic's own flag is his choice
 * for that clinic. A clinic whose kind does not match the module can never open it, which is why the kind is part of
 * the answer instead of a label on a screen.
 *
 * Nothing here is new patient data: a case carries the clinic's own word for it and a plan carries a name the clinic
 * typed. The bookings, the notes and the diagnosis tags stay where they were.
 */
export const CLINIC_MODULES = ['MODULE_DENTAL', 'MODULE_PHYSIO'] as const;
export type ClinicModuleKey = (typeof CLINIC_MODULES)[number];

export type ClinicModulesState = {
  kind: 'DENTAL' | 'PHYSIO' | null;
  dental: { platform: boolean; clinic: boolean; open: boolean };
  physio: { platform: boolean; clinic: boolean; open: boolean };
};

const KIND_OF: Record<ClinicModuleKey, 'DENTAL' | 'PHYSIO'> = {
  MODULE_DENTAL: 'DENTAL',
  MODULE_PHYSIO: 'PHYSIO',
};

/** Money leaves the database as a Decimal; the screens read a number, and null stays null instead of becoming zero. */
const money = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

@Injectable()
export class ClinicModulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
  ) {}

  /** What this clinic has, and why each module is open or shut. The panel draws itself from this one answer. */
  async state(organizationId: string): Promise<ClinicModulesState> {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { clinicKind: true, moduleDental: true, modulePhysio: true },
    });
    if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    const [dental, physio] = await Promise.all([this.features.isOn('MODULE_DENTAL'), this.features.isOn('MODULE_PHYSIO')]);
    return {
      kind: org.clinicKind ?? null,
      dental: { platform: dental, clinic: org.moduleDental, open: dental && org.moduleDental && org.clinicKind === 'DENTAL' },
      physio: { platform: physio, clinic: org.modulePhysio, open: physio && org.modulePhysio && org.clinicKind === 'PHYSIO' },
    };
  }

  /** The gate every other method goes through: closed is closed, and the answer says which of the two switches shut it. */
  private async assertOpen(organizationId: string, key: ClinicModuleKey): Promise<void> {
    const state = await this.state(organizationId);
    const part = key === 'MODULE_DENTAL' ? state.dental : state.physio;
    if (part.open) return;
    throw new ForbiddenException({
      code: 'MODULE_CLOSED',
      message: part.platform
        ? 'الوحدة دي مقفولة للعيادة دي. إدارة ميعاد بتفتحها من لوحة التحكم.'
        : 'الوحدة دي مقفولة على مستوى المنصة دلوقتي.',
      kind: KIND_OF[key],
    });
  }

  private async orgOf(organizationId: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true } });
    if (!org) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    return org;
  }

  // ---------- Dental: consumables ----------

  async materials(organizationId: string) {
    await this.assertOpen(organizationId, 'MODULE_DENTAL');
    const rows = await this.prisma.dentalMaterial.findMany({
      where: { organizationId, isActive: true },
      orderBy: [{ nameAr: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      nameAr: row.nameAr,
      unitAr: row.unitAr,
      quantity: row.quantity,
      minQuantity: row.minQuantity,
      unitCost: money(row.unitCost),
      low: row.quantity <= row.minQuantity,
    }));
  }

  async createMaterial(
    organizationId: string,
    dto: { nameAr: string; unitAr?: string; quantity?: number; minQuantity?: number; unitCost?: number | null },
  ) {
    await this.assertOpen(organizationId, 'MODULE_DENTAL');
    await this.orgOf(organizationId);
    const row = await this.prisma.dentalMaterial.create({
      data: {
        organizationId,
        nameAr: dto.nameAr.trim(),
        unitAr: (dto.unitAr ?? 'علبة').trim() || 'علبة',
        quantity: Math.max(0, Math.trunc(dto.quantity ?? 0)),
        minQuantity: Math.max(0, Math.trunc(dto.minQuantity ?? 0)),
        unitCost: dto.unitCost ?? null,
      },
    });
    return { id: row.id };
  }

  async updateMaterial(
    organizationId: string,
    id: string,
    dto: { nameAr?: string; unitAr?: string; quantity?: number; minQuantity?: number; unitCost?: number | null; isActive?: boolean },
  ) {
    await this.assertOpen(organizationId, 'MODULE_DENTAL');
    const found = await this.prisma.dentalMaterial.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!found) throw new NotFoundException({ code: 'MATERIAL_NOT_FOUND', message: 'Material not found' });
    await this.prisma.dentalMaterial.update({
      where: { id },
      data: {
        nameAr: dto.nameAr?.trim(),
        unitAr: dto.unitAr?.trim(),
        quantity: dto.quantity === undefined ? undefined : Math.max(0, Math.trunc(dto.quantity)),
        minQuantity: dto.minQuantity === undefined ? undefined : Math.max(0, Math.trunc(dto.minQuantity)),
        unitCost: dto.unitCost === undefined ? undefined : dto.unitCost,
        isActive: dto.isActive,
      },
    });
    return { updated: true };
  }

  /** Taking stock out: one tap when the clinic uses a box on a patient. Never below zero. */
  async useMaterial(organizationId: string, id: string, quantity: number) {
    await this.assertOpen(organizationId, 'MODULE_DENTAL');
    const found = await this.prisma.dentalMaterial.findFirst({ where: { id, organizationId }, select: { id: true, quantity: true } });
    if (!found) throw new NotFoundException({ code: 'MATERIAL_NOT_FOUND', message: 'Material not found' });
    const take = Math.trunc(quantity);
    if (!Number.isFinite(take) || take <= 0)
      throw new BadRequestException({ code: 'MATERIAL_BAD_QUANTITY', message: 'Quantity must be positive' });
    if (take > found.quantity) throw new BadRequestException({ code: 'MATERIAL_NOT_ENOUGH', message: `المخزون فيه ${found.quantity} بس.` });
    const row = await this.prisma.dentalMaterial.update({ where: { id }, data: { quantity: { decrement: take } } });
    return { quantity: row.quantity };
  }

  // ---------- Dental: procedure templates ----------

  async templates(organizationId: string) {
    await this.assertOpen(organizationId, 'MODULE_DENTAL');
    const rows = await this.prisma.dentalProcedureTemplate.findMany({
      where: { organizationId, isActive: true },
      orderBy: [{ nameAr: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      nameAr: row.nameAr,
      defaultPrice: money(row.defaultPrice),
      materialCost: money(row.materialCost),
      notesAr: row.notesAr,
    }));
  }

  async createTemplate(
    organizationId: string,
    dto: { nameAr: string; defaultPrice?: number | null; materialCost?: number | null; notesAr?: string | null },
  ) {
    await this.assertOpen(organizationId, 'MODULE_DENTAL');
    await this.orgOf(organizationId);
    const row = await this.prisma.dentalProcedureTemplate.create({
      data: {
        organizationId,
        nameAr: dto.nameAr.trim(),
        defaultPrice: dto.defaultPrice ?? null,
        materialCost: dto.materialCost ?? null,
        notesAr: dto.notesAr?.trim() || null,
      },
    });
    return { id: row.id };
  }

  async updateTemplate(
    organizationId: string,
    id: string,
    dto: { nameAr?: string; defaultPrice?: number | null; materialCost?: number | null; notesAr?: string | null; isActive?: boolean },
  ) {
    await this.assertOpen(organizationId, 'MODULE_DENTAL');
    const found = await this.prisma.dentalProcedureTemplate.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!found) throw new NotFoundException({ code: 'TEMPLATE_NOT_FOUND', message: 'Template not found' });
    await this.prisma.dentalProcedureTemplate.update({
      where: { id },
      data: {
        nameAr: dto.nameAr?.trim(),
        defaultPrice: dto.defaultPrice === undefined ? undefined : dto.defaultPrice,
        materialCost: dto.materialCost === undefined ? undefined : dto.materialCost,
        notesAr: dto.notesAr === undefined ? undefined : dto.notesAr?.trim() || null,
        isActive: dto.isActive,
      },
    });
    return { updated: true };
  }

  // ---------- Dental: the money on each case ----------

  async cases(organizationId: string, take = 50) {
    await this.assertOpen(organizationId, 'MODULE_DENTAL');
    const rows = await this.prisma.dentalCase.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(take, 1), 200),
    });
    return rows.map((row) => this.caseShape(row));
  }

  private caseShape(row: {
    id: string;
    procedureAr: string;
    patientLabel: string | null;
    price: unknown;
    materialCost: unknown;
    labCost: unknown;
    otherCost: unknown;
    status: string;
    notesAr: string | null;
    createdAt: Date;
  }) {
    const price = money(row.price) ?? 0;
    const cost = (money(row.materialCost) ?? 0) + (money(row.labCost) ?? 0) + (money(row.otherCost) ?? 0);
    return {
      id: row.id,
      procedureAr: row.procedureAr,
      patientLabel: row.patientLabel,
      price,
      materialCost: money(row.materialCost) ?? 0,
      labCost: money(row.labCost) ?? 0,
      otherCost: money(row.otherCost) ?? 0,
      margin: Number((price - cost).toFixed(2)),
      status: row.status,
      notesAr: row.notesAr,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async createCase(
    organizationId: string,
    branchId: string,
    dto: {
      procedureAr: string;
      templateId?: string | null;
      patientLabel?: string | null;
      price?: number;
      materialCost?: number;
      labCost?: number;
      otherCost?: number;
      notesAr?: string | null;
      bookingId?: string | null;
    },
  ) {
    await this.assertOpen(organizationId, 'MODULE_DENTAL');
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, organizationId }, select: { id: true } });
    if (!branch) throw new NotFoundException({ code: 'BOOKING_BRANCH_NOT_FOUND', message: 'Branch not found' });
    if (dto.templateId) {
      const template = await this.prisma.dentalProcedureTemplate.findFirst({
        where: { id: dto.templateId, organizationId },
        select: { id: true },
      });
      if (!template) throw new NotFoundException({ code: 'TEMPLATE_NOT_FOUND', message: 'Template not found' });
    }
    const row = await this.prisma.dentalCase.create({
      data: {
        organizationId,
        branchId,
        bookingId: dto.bookingId ?? null,
        templateId: dto.templateId ?? null,
        procedureAr: dto.procedureAr.trim(),
        patientLabel: dto.patientLabel?.trim() || null,
        price: dto.price ?? 0,
        materialCost: dto.materialCost ?? 0,
        labCost: dto.labCost ?? 0,
        otherCost: dto.otherCost ?? 0,
        notesAr: dto.notesAr?.trim() || null,
      },
    });
    return { id: row.id };
  }

  async updateCase(
    organizationId: string,
    id: string,
    dto: {
      procedureAr?: string;
      patientLabel?: string | null;
      price?: number;
      materialCost?: number;
      labCost?: number;
      otherCost?: number;
      status?: 'OPEN' | 'CLOSED';
      notesAr?: string | null;
    },
  ) {
    await this.assertOpen(organizationId, 'MODULE_DENTAL');
    const found = await this.prisma.dentalCase.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!found) throw new NotFoundException({ code: 'CASE_NOT_FOUND', message: 'Case not found' });
    await this.prisma.dentalCase.update({
      where: { id },
      data: {
        procedureAr: dto.procedureAr?.trim(),
        patientLabel: dto.patientLabel === undefined ? undefined : dto.patientLabel?.trim() || null,
        price: dto.price,
        materialCost: dto.materialCost,
        labCost: dto.labCost,
        otherCost: dto.otherCost,
        status: dto.status,
        notesAr: dto.notesAr === undefined ? undefined : dto.notesAr?.trim() || null,
      },
    });
    return { updated: true };
  }

  async deleteCase(organizationId: string, id: string) {
    await this.assertOpen(organizationId, 'MODULE_DENTAL');
    const found = await this.prisma.dentalCase.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!found) throw new NotFoundException({ code: 'CASE_NOT_FOUND', message: 'Case not found' });
    await this.prisma.dentalCase.delete({ where: { id } });
    return { deleted: true };
  }

  /** The month's numbers: how many cases, what came in, what it cost, and what is left. One read, no chart library. */
  async dentalSummary(organizationId: string) {
    await this.assertOpen(organizationId, 'MODULE_DENTAL');
    const rows = await this.prisma.dentalCase.findMany({
      where: { organizationId },
      select: { price: true, materialCost: true, labCost: true, otherCost: true, status: true },
    });
    let revenue = 0;
    let cost = 0;
    for (const row of rows) {
      revenue += money(row.price) ?? 0;
      cost += (money(row.materialCost) ?? 0) + (money(row.labCost) ?? 0) + (money(row.otherCost) ?? 0);
    }
    return {
      cases: rows.length,
      open: rows.filter((row) => row.status === 'OPEN').length,
      revenue: Number(revenue.toFixed(2)),
      cost: Number(cost.toFixed(2)),
      margin: Number((revenue - cost).toFixed(2)),
    };
  }

  // ---------- Physiotherapy: packages ----------

  async packages(organizationId: string) {
    await this.assertOpen(organizationId, 'MODULE_PHYSIO');
    const rows = await this.prisma.physioPackage.findMany({ where: { organizationId, isActive: true }, orderBy: { nameAr: 'asc' } });
    return rows.map((row) => ({ id: row.id, nameAr: row.nameAr, sessionsCount: row.sessionsCount, price: money(row.price) }));
  }

  async createPackage(organizationId: string, dto: { nameAr: string; sessionsCount: number; price?: number | null }) {
    await this.assertOpen(organizationId, 'MODULE_PHYSIO');
    await this.orgOf(organizationId);
    const count = Math.trunc(dto.sessionsCount);
    if (!Number.isFinite(count) || count < 1)
      throw new BadRequestException({ code: 'PACKAGE_BAD_SESSIONS', message: 'sessionsCount must be at least 1' });
    const row = await this.prisma.physioPackage.create({
      data: { organizationId, nameAr: dto.nameAr.trim(), sessionsCount: count, price: dto.price ?? null },
    });
    return { id: row.id };
  }

  async updatePackage(
    organizationId: string,
    id: string,
    dto: { nameAr?: string; sessionsCount?: number; price?: number | null; isActive?: boolean },
  ) {
    await this.assertOpen(organizationId, 'MODULE_PHYSIO');
    const found = await this.prisma.physioPackage.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!found) throw new NotFoundException({ code: 'PACKAGE_NOT_FOUND', message: 'Package not found' });
    await this.prisma.physioPackage.update({
      where: { id },
      data: {
        nameAr: dto.nameAr?.trim(),
        sessionsCount: dto.sessionsCount === undefined ? undefined : Math.max(1, Math.trunc(dto.sessionsCount)),
        price: dto.price === undefined ? undefined : dto.price,
        isActive: dto.isActive,
      },
    });
    return { updated: true };
  }

  // ---------- Physiotherapy: plans and sessions ----------

  async plans(organizationId: string, status?: 'ACTIVE' | 'DONE' | 'STOPPED') {
    await this.assertOpen(organizationId, 'MODULE_PHYSIO');
    const rows = await this.prisma.physioPlan.findMany({
      where: { organizationId, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { sessions: { orderBy: { number: 'asc' } }, package: { select: { nameAr: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      patientLabel: row.patientLabel,
      diagnosisAr: row.diagnosisAr,
      totalSessions: row.totalSessions,
      done: row.sessions.filter((session) => session.attendedAt).length,
      status: row.status,
      price: money(row.price),
      packageName: row.package?.nameAr ?? null,
      notesAr: row.notesAr,
      sessions: row.sessions.map((session) => ({
        id: session.id,
        number: session.number,
        scheduledAt: session.scheduledAt?.toISOString() ?? null,
        attendedAt: session.attendedAt?.toISOString() ?? null,
        noteAr: session.noteAr,
      })),
    }));
  }

  async createPlan(
    organizationId: string,
    branchId: string,
    dto: {
      patientLabel: string;
      totalSessions: number;
      packageId?: string | null;
      diagnosisAr?: string | null;
      price?: number | null;
      notesAr?: string | null;
      bookingId?: string | null;
    },
  ) {
    await this.assertOpen(organizationId, 'MODULE_PHYSIO');
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, organizationId }, select: { id: true } });
    if (!branch) throw new NotFoundException({ code: 'BOOKING_BRANCH_NOT_FOUND', message: 'Branch not found' });
    let total = Math.trunc(dto.totalSessions);
    let price = dto.price ?? null;
    if (dto.packageId) {
      const pack = await this.prisma.physioPackage.findFirst({
        where: { id: dto.packageId, organizationId },
        select: { sessionsCount: true, price: true },
      });
      if (!pack) throw new NotFoundException({ code: 'PACKAGE_NOT_FOUND', message: 'Package not found' });
      // A plan opened from a package takes the package's count and price: two truths about one course is how a
      // receptionist ends up telling the patient a number the panel disagrees with.
      total = pack.sessionsCount;
      price = price ?? money(pack.price);
    }
    if (!Number.isFinite(total) || total < 1)
      throw new BadRequestException({ code: 'PLAN_BAD_SESSIONS', message: 'totalSessions must be at least 1' });
    const row = await this.prisma.physioPlan.create({
      data: {
        organizationId,
        branchId,
        packageId: dto.packageId ?? null,
        bookingId: dto.bookingId ?? null,
        patientLabel: dto.patientLabel.trim(),
        diagnosisAr: dto.diagnosisAr?.trim() || null,
        totalSessions: total,
        price,
        notesAr: dto.notesAr?.trim() || null,
      },
    });
    return { id: row.id, totalSessions: total, price };
  }

  async updatePlan(
    organizationId: string,
    id: string,
    dto: {
      patientLabel?: string;
      diagnosisAr?: string | null;
      totalSessions?: number;
      price?: number | null;
      status?: 'ACTIVE' | 'DONE' | 'STOPPED';
      notesAr?: string | null;
    },
  ) {
    await this.assertOpen(organizationId, 'MODULE_PHYSIO');
    const found = await this.prisma.physioPlan.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!found) throw new NotFoundException({ code: 'PLAN_NOT_FOUND', message: 'Plan not found' });
    await this.prisma.physioPlan.update({
      where: { id },
      data: {
        patientLabel: dto.patientLabel?.trim(),
        diagnosisAr: dto.diagnosisAr === undefined ? undefined : dto.diagnosisAr?.trim() || null,
        totalSessions: dto.totalSessions === undefined ? undefined : Math.max(1, Math.trunc(dto.totalSessions)),
        price: dto.price === undefined ? undefined : dto.price,
        status: dto.status,
        notesAr: dto.notesAr === undefined ? undefined : dto.notesAr?.trim() || null,
      },
    });
    return { updated: true };
  }

  /** One more session on the plan, numbered after the last one. Nothing about the patient is copied anywhere. */
  async addSession(organizationId: string, planId: string, dto: { scheduledAt?: string | null; noteAr?: string | null }) {
    await this.assertOpen(organizationId, 'MODULE_PHYSIO');
    const plan = await this.prisma.physioPlan.findFirst({
      where: { id: planId, organizationId },
      select: { id: true, sessions: { select: { number: true }, orderBy: { number: 'desc' }, take: 1 } },
    });
    if (!plan) throw new NotFoundException({ code: 'PLAN_NOT_FOUND', message: 'Plan not found' });
    const next = (plan.sessions[0]?.number ?? 0) + 1;
    const when = dto.scheduledAt ? new Date(dto.scheduledAt) : null;
    if (when && Number.isNaN(when.getTime())) throw new BadRequestException({ code: 'SESSION_BAD_DATE', message: 'Invalid date' });
    const row = await this.prisma.physioSession.create({
      data: { planId, number: next, scheduledAt: when, noteAr: dto.noteAr?.trim() || null },
    });
    return { id: row.id, number: next };
  }

  /** The patient came: the session is marked attended, and a plan whose sessions are all done closes itself. */
  async markSession(organizationId: string, planId: string, sessionId: string, attended: boolean, noteAr?: string | null) {
    await this.assertOpen(organizationId, 'MODULE_PHYSIO');
    const plan = await this.prisma.physioPlan.findFirst({
      where: { id: planId, organizationId },
      select: { id: true, totalSessions: true, sessions: { select: { id: true, attendedAt: true } } },
    });
    if (!plan) throw new NotFoundException({ code: 'PLAN_NOT_FOUND', message: 'Plan not found' });
    const session = plan.sessions.find((row) => row.id === sessionId);
    if (!session) throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not found' });
    await this.prisma.physioSession.update({
      where: { id: sessionId },
      data: {
        attendedAt: attended ? (session.attendedAt ?? new Date()) : null,
        noteAr: noteAr === undefined ? undefined : noteAr?.trim() || null,
      },
    });
    const attendedCount = plan.sessions.filter((row) => (row.id === sessionId ? attended : !!row.attendedAt)).length;
    const finished = attendedCount >= plan.totalSessions;
    if (finished) await this.prisma.physioPlan.update({ where: { id: planId }, data: { status: 'DONE' } });
    return { attended: attendedCount, total: plan.totalSessions, done: finished };
  }

  async deletePlan(organizationId: string, id: string) {
    await this.assertOpen(organizationId, 'MODULE_PHYSIO');
    const found = await this.prisma.physioPlan.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!found) throw new NotFoundException({ code: 'PLAN_NOT_FOUND', message: 'Plan not found' });
    await this.prisma.physioPlan.delete({ where: { id } });
    return { deleted: true };
  }
}
