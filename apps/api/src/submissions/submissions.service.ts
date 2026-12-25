import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturesService } from '../growth/features.service';
import { FacilitySubmissionDto } from './submissions.dto';

type Payload = {
  organization?: { name?: string; type?: string; description?: string | null; logoUrl?: string | null };
  branch?: {
    name?: string;
    addressLine?: string;
    phone?: string | null;
    directions?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    hours?: Array<{ weekday: number; opensAt: string; closesAt: string }>;
  };
  services?: Array<{
    id?: string;
    nameAr?: string;
    category?: string;
    price?: number | null;
    durationMinutes?: number | null;
    isActive?: boolean;
  }>;
};

const clean = (value: string | null | undefined, max: number): string | null => {
  const text = (value ?? '').trim().replace(/\s+/g, ' ');
  return text ? text.slice(0, max) : null;
};

/**
 * A facility editing its own data, and the owner approving it.
 *
 * With the FACILITY_REVIEW switch off nothing here runs: the staff screens save straight to the live tables exactly as
 * they always did. With it on, a facility's edit becomes a row in `facility_submissions` and nothing it wrote reaches a
 * public page until the owner approves — and he can correct any field first, which is what actually publishes.
 */
@Injectable()
export class SubmissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
  ) {}

  /**
   * Whether edits go through review for this clinic right now. It is sold in «مشترك ميعاد», so a clinic on
   * «بداية ميعاد» saves directly — and the platform switch still turns it off for everyone.
   */
  async reviewOn(organizationId: string | null | undefined): Promise<boolean> {
    return this.features.featureOpenForClinic(organizationId, 'FACILITY_REVIEW');
  }

  /** The live values a reviewer compares against, in the same shape a submission uses. */
  async liveSnapshot(organizationId: string, branchId: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, organizationId },
      select: {
        id: true,
        name: true,
        addressLine: true,
        phone: true,
        directions: true,
        latitude: true,
        longitude: true,
        organization: { select: { id: true, name: true, type: true, description: true, logoUrl: true } },
        hours: { orderBy: [{ weekday: 'asc' }, { opensAt: 'asc' }], select: { weekday: true, opensAt: true, closesAt: true } },
        services: {
          where: { isActive: true },
          select: { id: true, price: true, durationMinutes: true, medicalService: { select: { nameAr: true, category: true } } },
        },
      },
    });
    if (!branch) throw new NotFoundException({ code: 'ORG_BRANCH_NOT_FOUND', message: 'Branch not found in this organization' });
    return {
      organization: {
        name: branch.organization.name,
        type: branch.organization.type,
        description: branch.organization.description,
        logoUrl: branch.organization.logoUrl,
      },
      branch: {
        name: branch.name,
        addressLine: branch.addressLine,
        phone: branch.phone,
        directions: branch.directions,
        latitude: branch.latitude === null ? null : Number(branch.latitude),
        longitude: branch.longitude === null ? null : Number(branch.longitude),
        hours: branch.hours,
      },
      services: branch.services.map((s) => ({
        id: s.id,
        nameAr: s.medicalService.nameAr,
        category: s.medicalService.category,
        price: s.price === null ? null : Number(s.price),
        durationMinutes: s.durationMinutes,
        isActive: true,
      })),
    };
  }

  /** The facility sends what it filled in. One open request per branch: a second submission replaces the first. */
  async submit(userId: string, organizationId: string, branchId: string, dto: FacilitySubmissionDto) {
    if (!(await this.reviewOn(organizationId))) {
      throw new BadRequestException({ code: 'SUBMISSION_REVIEW_OFF', message: 'Facility review is off; save the profile directly' });
    }
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, organizationId }, select: { id: true } });
    if (!branch) throw new NotFoundException({ code: 'ORG_BRANCH_NOT_FOUND', message: 'Branch not found in this organization' });
    const payload = this.normalize(dto);
    if (!payload.organization && !payload.branch && !payload.services)
      throw new BadRequestException({ code: 'SUBMISSION_NOTHING', message: 'Nothing to submit' });

    const open = await this.prisma.facilitySubmission.findFirst({
      where: { branchId, status: 'PENDING' },
      select: { id: true, payload: true },
    });
    // A second submission adds to the open one field by field instead of replacing it, so a facility that fixes one
    // thing does not silently withdraw the rest of what it asked for.
    const merged = open ? this.merge(open.payload as Payload, payload) : payload;
    const saved = await this.prisma.$transaction(async (tx) => {
      const row = open
        ? await tx.facilitySubmission.update({
            where: { id: open.id },
            data: {
              payload: merged as Prisma.InputJsonValue,
              note: clean(dto.note, 600) ?? (open ? undefined : null),
              submittedByUserId: userId,
              adminPayload: Prisma.DbNull,
            },
          })
        : await tx.facilitySubmission.create({
            data: {
              organizationId,
              branchId,
              submittedByUserId: userId,
              payload: payload as Prisma.InputJsonValue,
              note: clean(dto.note, 600),
            },
          });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorType: AuditActorType.USER,
          action: 'FACILITY_SUBMISSION_SENT',
          entityType: 'FacilitySubmission',
          entityId: row.id,
          metadata: { organizationId, branchId, fields: Object.keys(payload) },
        },
      });
      return row;
    });
    return { id: saved.id, status: saved.status, createdAt: saved.createdAt };
  }

  /** What the facility sees in its own panel: its open request (if any) and the last decision on it. */
  async forBranch(organizationId: string, branchId: string) {
    const [review, pending, lastDecision] = await Promise.all([
      this.reviewOn(organizationId),
      this.prisma.facilitySubmission.findFirst({ where: { organizationId, branchId, status: 'PENDING' }, orderBy: { createdAt: 'desc' } }),
      this.prisma.facilitySubmission.findFirst({
        where: { organizationId, branchId, status: { in: ['APPROVED', 'REJECTED'] } },
        orderBy: { decidedAt: 'desc' },
      }),
    ]);
    return {
      review,
      pending: pending ? { id: pending.id, payload: pending.payload, note: pending.note, createdAt: pending.createdAt } : null,
      lastDecision: lastDecision
        ? {
            id: lastDecision.id,
            status: lastDecision.status,
            reason: lastDecision.decisionReason,
            decidedAt: lastDecision.decidedAt,
            changed: lastDecision.adminPayload !== null,
          }
        : null,
    };
  }

  // ---------- The owner's side ----------

  async list(status = 'PENDING') {
    const where = status === 'ALL' ? {} : { status: status as 'PENDING' | 'APPROVED' | 'REJECTED' };
    const rows = await this.prisma.facilitySubmission.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      take: 100,
      select: {
        id: true,
        status: true,
        payload: true,
        adminPayload: true,
        note: true,
        decisionReason: true,
        createdAt: true,
        decidedAt: true,
        organizationId: true,
        branchId: true,
        organization: { select: { name: true, type: true } },
        branch: { select: { name: true, addressLine: true } },
      },
    });
    // The live values come along, so the panel can show what changes without a second request per row.
    const live = new Map<string, Awaited<ReturnType<SubmissionsService['liveSnapshot']>> | null>();
    for (const row of rows) {
      if (!live.has(row.branchId)) {
        live.set(row.branchId, await this.liveSnapshot(row.organizationId, row.branchId).catch(() => null));
      }
    }
    return { items: rows.map((row) => ({ ...row, live: live.get(row.branchId) ?? null })) };
  }

  /** The owner correcting a submission. Nothing is published here; the correction is what an approval would apply. */
  async correct(adminId: string, id: string, dto: FacilitySubmissionDto) {
    const current = await this.prisma.facilitySubmission.findUnique({ where: { id }, select: { id: true, status: true, payload: true } });
    if (!current) throw new NotFoundException({ code: 'SUBMISSION_SUBMISSION_NOT_FOUND', message: 'Submission not found' });
    if (current.status !== 'PENDING')
      throw new BadRequestException({
        code: 'SUBMISSION_ONLY_A_PENDING_SUBMISSION_CAN_BE',
        message: 'Only a pending submission can be corrected',
      });
    // The owner corrects fields; everything the facility asked for and he left alone stays as the facility sent it.
    const payload = this.merge(current.payload as Payload, this.normalize(dto));
    const saved = await this.prisma.facilitySubmission.update({
      where: { id },
      data: { adminPayload: payload as Prisma.InputJsonValue },
      select: { id: true, payload: true, adminPayload: true },
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action: 'FACILITY_SUBMISSION_CORRECTED',
        entityType: 'FacilitySubmission',
        entityId: id,
        metadata: { platformAdminId: adminId, fields: Object.keys(payload) },
      },
    });
    return saved;
  }

  /**
   * Approving publishes: the owner's corrected copy when he made one, otherwise exactly what the facility sent. The
   * live tables are the only thing a public page reads, so this is the one place a facility's words become public.
   */
  async approve(adminId: string, id: string, reason?: string) {
    const row = await this.prisma.facilitySubmission.findUnique({ where: { id } });
    if (!row) throw new NotFoundException({ code: 'SUBMISSION_SUBMISSION_NOT_FOUND', message: 'Submission not found' });
    if (row.status !== 'PENDING')
      throw new BadRequestException({
        code: 'SUBMISSION_THIS_SUBMISSION_WAS_ALREADY_DECIDED',
        message: 'This submission was already decided',
      });
    const payload = (row.adminPayload ?? row.payload) as Payload;
    await this.prisma.$transaction(async (tx) => {
      await this.apply(tx, row.organizationId, row.branchId, payload);
      await tx.facilitySubmission.update({
        where: { id },
        data: { status: 'APPROVED', decisionReason: clean(reason, 500), decidedByAdminId: adminId, decidedAt: new Date() },
      });
      // One open request per branch: an older pending one is closed with the decision that published this one.
      await tx.facilitySubmission.updateMany({
        where: { branchId: row.branchId, status: 'PENDING', id: { not: id } },
        data: { status: 'REJECTED', decisionReason: 'اتنشر طلب أحدث من نفس الفرع', decidedByAdminId: adminId, decidedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'FACILITY_SUBMISSION_APPROVED',
          entityType: 'FacilitySubmission',
          entityId: id,
          reason: clean(reason, 500),
          metadata: {
            platformAdminId: adminId,
            organizationId: row.organizationId,
            branchId: row.branchId,
            corrected: row.adminPayload !== null,
          },
        },
      });
    });
    return { id, status: 'APPROVED' as const };
  }

  async reject(adminId: string, id: string, reason: string) {
    const row = await this.prisma.facilitySubmission.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!row) throw new NotFoundException({ code: 'SUBMISSION_SUBMISSION_NOT_FOUND', message: 'Submission not found' });
    if (row.status !== 'PENDING')
      throw new BadRequestException({
        code: 'SUBMISSION_THIS_SUBMISSION_WAS_ALREADY_DECIDED',
        message: 'This submission was already decided',
      });
    await this.prisma.facilitySubmission.update({
      where: { id },
      data: { status: 'REJECTED', decisionReason: clean(reason, 500), decidedByAdminId: adminId, decidedAt: new Date() },
    });
    await this.prisma.auditLog.create({
      data: {
        actorType: AuditActorType.ADMIN,
        action: 'FACILITY_SUBMISSION_REJECTED',
        entityType: 'FacilitySubmission',
        entityId: id,
        reason: clean(reason, 500),
        metadata: { platformAdminId: adminId },
      },
    });
    return { id, status: 'REJECTED' as const };
  }

  /** Writes an approved payload onto the live rows. Every field it touches is one the facility proposed. */
  private async apply(tx: Prisma.TransactionClient, organizationId: string, branchId: string, payload: Payload) {
    const org = payload.organization ?? {};
    const orgData: Prisma.OrganizationUpdateInput = {};
    if (org.name !== undefined) orgData.name = clean(org.name, 180)!;
    if (org.type !== undefined) orgData.type = org.type as Prisma.OrganizationUpdateInput['type'];
    if (org.description !== undefined) orgData.description = clean(org.description, 1200);
    if (org.logoUrl !== undefined) orgData.logoUrl = clean(org.logoUrl, 500);
    if (Object.keys(orgData).length) await tx.organization.update({ where: { id: organizationId }, data: orgData });

    const branch = payload.branch ?? {};
    const branchData: Prisma.BranchUpdateInput = {};
    if (branch.name !== undefined) branchData.name = clean(branch.name, 160)!;
    if (branch.addressLine !== undefined) branchData.addressLine = clean(branch.addressLine, 300)!;
    if (branch.phone !== undefined) branchData.phone = clean(branch.phone, 20);
    if (branch.directions !== undefined) branchData.directions = clean(branch.directions, 500);
    if (branch.latitude !== undefined)
      branchData.latitude = branch.latitude === null ? null : new Prisma.Decimal(branch.latitude.toFixed(6));
    if (branch.longitude !== undefined)
      branchData.longitude = branch.longitude === null ? null : new Prisma.Decimal(branch.longitude.toFixed(6));
    if (Object.keys(branchData).length) await tx.branch.update({ where: { id: branchId }, data: branchData });

    if (branch.hours !== undefined) {
      await tx.branchHours.deleteMany({ where: { branchId } });
      if (branch.hours.length)
        await tx.branchHours.createMany({
          data: branch.hours.map((h) => ({ branchId, weekday: h.weekday, opensAt: h.opensAt, closesAt: h.closesAt })),
        });
    }

    for (const service of payload.services ?? []) {
      if (service.id) {
        const current = await tx.branchService.findFirst({ where: { id: service.id, branchId }, select: { id: true } });
        if (!current) continue; // a service that moved or vanished is skipped rather than guessed at
        await tx.branchService.update({
          where: { id: service.id },
          data: {
            ...(service.price !== undefined ? { price: service.price === null ? null : new Prisma.Decimal(service.price) } : {}),
            ...(service.durationMinutes !== undefined ? { durationMinutes: service.durationMinutes } : {}),
            ...(service.isActive !== undefined ? { isActive: service.isActive } : {}),
          },
        });
        continue;
      }
      if (!service.nameAr) continue;
      // A brand-new service the facility proposed: created under the branch, active, priced as it asked.
      const medical = await tx.medicalService.create({
        data: { nameAr: clean(service.nameAr, 180)!, category: (service.category ?? 'OTHER') as 'CONSULTATION' },
      });
      await tx.branchService.create({
        data: {
          branchId,
          medicalServiceId: medical.id,
          bookingMode: 'REQUEST',
          price: service.price === undefined || service.price === null ? null : new Prisma.Decimal(service.price),
          durationMinutes: service.durationMinutes ?? null,
        },
      });
    }
  }

  /** Adds the new submission onto the open one: a field the facility sent this time wins, the rest stands. */
  private merge(previous: Payload, next: Payload): Payload {
    const out: Payload = { ...previous };
    if (next.organization) out.organization = { ...(previous.organization ?? {}), ...next.organization };
    if (next.branch) out.branch = { ...(previous.branch ?? {}), ...next.branch };
    if (next.services) out.services = next.services;
    return out;
  }

  /** Keeps only the fields the facility actually sent, so an approval never overwrites a field with an empty one. */
  private normalize(dto: FacilitySubmissionDto): Payload {
    const out: Payload = {};
    const org = dto.organization ?? {};
    const orgOut: Payload['organization'] = {};
    if (org.name !== undefined) orgOut.name = clean(org.name, 180)!;
    if (org.type !== undefined) orgOut.type = org.type;
    if (org.description !== undefined) orgOut.description = clean(org.description, 1200);
    if (org.logoUrl !== undefined) orgOut.logoUrl = clean(org.logoUrl, 500);
    if (Object.keys(orgOut).length) out.organization = orgOut;

    const branch = dto.branch ?? {};
    const branchOut: Payload['branch'] = {};
    if (branch.name !== undefined) branchOut.name = clean(branch.name, 160)!;
    if (branch.addressLine !== undefined) branchOut.addressLine = clean(branch.addressLine, 300)!;
    if (branch.phone !== undefined) branchOut.phone = clean(branch.phone, 20);
    if (branch.directions !== undefined) branchOut.directions = clean(branch.directions, 500);
    if (branch.latitude !== undefined) branchOut.latitude = branch.latitude;
    if (branch.longitude !== undefined) branchOut.longitude = branch.longitude;
    if (branch.hours !== undefined)
      branchOut.hours = branch.hours.map((h) => ({ weekday: h.weekday, opensAt: h.opensAt, closesAt: h.closesAt }));
    if (Object.keys(branchOut).length) out.branch = branchOut;

    if (dto.services !== undefined) {
      out.services = dto.services.map((s) => ({
        ...(s.id ? { id: s.id } : {}),
        ...(s.nameAr !== undefined ? { nameAr: clean(s.nameAr, 180)! } : {}),
        ...(s.category !== undefined ? { category: s.category } : {}),
        ...(s.price !== undefined ? { price: s.price } : {}),
        ...(s.durationMinutes !== undefined ? { durationMinutes: s.durationMinutes } : {}),
        ...(s.isActive !== undefined ? { isActive: s.isActive } : {}),
      }));
    }
    return out;
  }
}
