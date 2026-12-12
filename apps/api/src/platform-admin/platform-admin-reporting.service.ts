import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { AuditActorType, VerificationStatus } from '../generated/prisma/client';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentsService } from '../payments/payments.service';
import { sqlTable } from '../common/db-schema';
import { settleDirectoryClaim } from './directory-claim-outcome';

/**
 * What the platform owner looks at and decides: the dashboard and its trends, the audit log, and the review
 * queues for clinics, doctors, places, branches and services.
 *
 * Split out of the same service as the sign-in half. Nothing here reads a password, a TOTP secret or a session
 * token, which is why it can be read on its own.
 */
@Injectable()
export class PlatformAdminReportingService {
  constructor(private readonly prisma: PrismaService, private readonly payments: PaymentsService) {}

  async dashboard() {
    const [organizationsPending, organizationsVerified, doctorsPending, branchesInactive, servicesInactive] = await Promise.all([
      this.prisma.organization.count({ where: { verificationStatus: { in: ['UNVERIFIED', 'PENDING'] } } }),
      this.prisma.organization.count({ where: { verificationStatus: 'VERIFIED' } }),
      this.prisma.doctorProfile.count({ where: { verification: { in: ['UNVERIFIED', 'PENDING'] } } }),
      this.prisma.branch.count({ where: { isActive: false } }),
      this.prisma.branchService.count({ where: { isActive: false } }),
    ]);
    return { organizationsPending, organizationsVerified, doctorsPending, branchesInactive, servicesInactive };
  }


  /** Key numbers for the owner of the platform. Counts only: no patient names, phones or booking details. */
  async overview(days = 30) {
    const d = Math.min(Math.max(Math.floor(days) || 30, 1), 90);
    // One definition of "a booking" for every number below, the same one the analytics report uses: the appointment
    // date in Cairo (the confirmed time, or the time the patient asked for when it is still a request). The window is
    // the last d days up to the end of today; appointments after today are counted apart as "upcoming" (active bookings only, like the analytics report), so a booking
    // made today for next week is neither lost nor mixed into past days.
    const cairoDay = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
    const todayKey = cairoDay(Date.now());
    const fromKey = cairoDay(Date.now() - (d - 1) * 86400_000);
    const start = new Date(`${fromKey}T00:00:00+02:00`);
    const todayStart = new Date(`${todayKey}T00:00:00+02:00`);
    const tomorrowStart = new Date(todayStart.getTime() + 86400_000);
    const since = new Date(Date.now() - d * 86400_000);
    const appt = (gte: Date, lt?: Date) => ({ OR: [
      { confirmedStartAt: { gte, ...(lt ? { lt } : {}) } },
      { confirmedStartAt: null, preferredStartAt: { gte, ...(lt ? { lt } : {}) } },
    ] });
    const inWindow = appt(start, tomorrowStart);
    const [orgByStatus, bookingByStatus, bySource, todayCount, upcoming, madeInWindow, newOrgs, users, listings, activeBranches, topServices] = await Promise.all([
      this.prisma.organization.groupBy({ by: ['verificationStatus'], _count: { _all: true } }),
      this.prisma.booking.groupBy({ by: ['status'], where: inWindow, _count: { _all: true } }),
      this.prisma.booking.groupBy({ by: ['source'], where: inWindow, _count: { _all: true } }),
      this.prisma.booking.count({ where: appt(todayStart, tomorrowStart) }),
      this.prisma.booking.count({ where: { AND: [appt(tomorrowStart), { status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] } }] } }),
      this.prisma.booking.count({ where: { createdAt: { gte: since } } }),
      this.prisma.organization.count({ where: { createdAt: { gte: since } } }),
      this.prisma.user.count({ where: { createdAt: { gte: since } } }),
      this.prisma.directoryListing.count(),
      this.prisma.branch.count({ where: { isActive: true } }),
      this.prisma.booking.groupBy({ by: ['branchServiceId'], where: inWindow, _count: { _all: true }, orderBy: { _count: { branchServiceId: 'desc' } }, take: 5 }),
    ]);
    const perDayRows = await this.prisma.$queryRaw<Array<{ day: string; n: number }>>`SELECT to_char(COALESCE(confirmed_start_at, preferred_start_at) AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS day, count(*)::int AS n FROM ${Prisma.raw(sqlTable('bookings'))} WHERE COALESCE(confirmed_start_at, preferred_start_at) >= ${start} AND COALESCE(confirmed_start_at, preferred_start_at) < ${tomorrowStart} GROUP BY 1`;
    const perDay = new Map(perDayRows.map((r) => [r.day, Number(r.n)]));
    const daily = Array.from({ length: d }, (_, i) => { const date = cairoDay(Date.now() - (d - 1 - i) * 86400_000); return { date, bookings: perDay.get(date) ?? 0 }; });
    const names = await this.prisma.branchService.findMany({ where: { id: { in: topServices.map((t) => t.branchServiceId) } }, select: { id: true, medicalService: { select: { nameAr: true } } } });
    const nm = new Map(names.map((n) => [n.id, n.medicalService.nameAr]));
    const st = Object.fromEntries(bookingByStatus.map((b) => [b.status, b._count._all])) as Record<string, number>;
    const total = Object.values(st).reduce((a, b) => a + b, 0);
    const closed = (st.COMPLETED ?? 0) + (st.NO_SHOW ?? 0);
    return {
      days: d, daily,
      window: { from: fromKey, to: todayKey, basis: 'APPOINTMENT_DATE', timeZone: 'Africa/Cairo' },
      clinicsByStatus: Object.fromEntries(orgByStatus.map((o) => [o.verificationStatus, o._count._all])),
      activeBranches, directoryListings: listings, newClinics: newOrgs, newAccounts: users,
      bookings: { total, today: todayCount, upcoming, madeInWindow, byStatus: st, bySource: Object.fromEntries(bySource.map((b) => [b.source, b._count._all])) },
      rates: { noShowPct: closed ? Math.round(((st.NO_SHOW ?? 0) / closed) * 100) : null, cancelPct: total ? Math.round(((st.CANCELLED ?? 0) / total) * 100) : null },
      topServices: topServices.map((t) => ({ name: nm.get(t.branchServiceId) ?? '', bookings: t._count._all })),
    };
  }

  /** Recent audit entries. Metadata is not returned (it may hold contact details); action, entity and reason are enough to review. */
  async auditLog(limit = 50) {
    const rows = await this.prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: Math.min(Math.max(Math.floor(limit) || 50, 1), 200),
      select: { id: true, action: true, actorType: true, entityType: true, entityId: true, reason: true, createdAt: true } });
    return { entries: rows };
  }

  async reviewQueues() {
    const [organizations, doctors] = await Promise.all([
      this.prisma.organization.findMany({
        where: { verificationStatus: { in: ['UNVERIFIED', 'PENDING'] } },
        orderBy: { createdAt: 'asc' }, take: 100,
        select: { id: true, name: true, type: true, verificationStatus: true, createdAt: true,
          branches: { select: { id: true, name: true, addressLine: true, village: { select: { nameAr: true } } } } },
      }),
      this.prisma.doctorProfile.findMany({
        where: { verification: { in: ['UNVERIFIED', 'PENDING'] } },
        orderBy: { fullName: 'asc' }, take: 100,
        select: { id: true, fullName: true, professionalBio: true, credentialRef: true, verification: true,
          specialties: { select: { specialty: { select: { nameAr: true } } } },
          organizationLinks: { where: { isActive: true }, select: { branch: { select: { id: true, name: true, organization: { select: { id: true, name: true, verificationStatus: true } } } } } } },
      }),
    ]);
    return { organizations, doctors };
  }

  /** Branches with their services so an admin can activate or deactivate them. Inactive first. */
  async branchCatalog(filter: 'all' | 'inactive') {
    const where = filter === 'inactive' ? { OR: [{ isActive: false }, { services: { some: { isActive: false } } }] } : {};
    const branches = await this.prisma.branch.findMany({
      where, orderBy: [{ isActive: 'asc' }, { name: 'asc' }], take: 100,
      select: { id: true, name: true, addressLine: true, isActive: true, village: { select: { nameAr: true } },
        organization: { select: { id: true, name: true, verificationStatus: true } },
        services: { orderBy: { isActive: 'asc' }, select: { id: true, isActive: true, bookingMode: true, medicalService: { select: { nameAr: true } }, doctor: { select: { fullName: true, verification: true } } } } },
    });
    return { branches: branches.map((b) => ({
      ...b,
      canActivate: b.organization.verificationStatus === 'VERIFIED',
      services: b.services.map((sv) => ({ ...sv, canActivate: b.isActive && b.organization.verificationStatus === 'VERIFIED' && (!sv.doctor || sv.doctor.verification === 'VERIFIED') })),
    })) };
  }

  async reviewOrganization(adminId: string, organizationId: string, decision: 'VERIFIED' | 'REJECTED', reason: string) {
    const current = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, verificationStatus: true } });
    if (!current) throw new NotFoundException('Organization not found');
    if (!['UNVERIFIED', 'PENDING', 'REJECTED'].includes(current.verificationStatus)) {
      throw new BadRequestException('Organization is not in a reviewable state');
    }
    return this.prisma.$transaction(async tx => {
      const updated = await tx.organization.update({ where: { id: organizationId }, data: {
        verificationStatus: decision as VerificationStatus,
        verifiedAt: decision === 'VERIFIED' ? new Date() : null,
        lastReviewedAt: new Date(),
      } });
      await tx.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN, action: `ORGANIZATION_${decision}`,
        entityType: 'Organization', entityId: organizationId, reason,
        metadata: { platformAdminId: adminId, previousStatus: current.verificationStatus, newStatus: decision },
      } });
      // Approving an organisation that claimed a directory place is what puts that place on its page.
      await settleDirectoryClaim(tx, organizationId, decision, { type: 'ADMIN', id: adminId, reason });
      return updated;
    });
  }

  /** Verified clinics with where their online payments go. Only an admin can set PLATFORM. No keys are returned. */
  async paymentDestinations() {
    const orgs = await this.prisma.organization.findMany({
      where: { verificationStatus: 'VERIFIED' }, orderBy: { name: 'asc' }, take: 200,
      select: { id: true, name: true, paymentDestination: true, paymentAccount: { select: { id: true } } },
    });
    return {
      platformAccountAvailable: this.payments.platformDestinationAvailable(),
      organizations: orgs.map((o) => ({ id: o.id, name: o.name, destination: o.paymentDestination, hasOwnAccount: !!o.paymentAccount })),
    };
  }

  setPaymentDestination(adminId: string, organizationId: string, destination: 'CLINIC' | 'PLATFORM') {
    return this.payments.setDestination(organizationId, destination, { type: 'ADMIN', id: adminId });
  }

  async directoryListings(status?: string) {
    const where = status && ['UNVERIFIED', 'VERIFIED', 'REJECTED'].includes(status) ? { verificationStatus: status as VerificationStatus } : {};
    const [items, groups] = await Promise.all([
      this.prisma.directoryListing.findMany({ where, orderBy: [{ specialtyAr: 'asc' }, { nameAr: 'asc' }] }),
      this.prisma.directoryListing.groupBy({ by: ['specialtyAr', 'verificationStatus'], _count: { _all: true } }),
    ]);
    const counts: Record<string, Record<string, number>> = {};
    for (const g of groups) (counts[g.specialtyAr] ??= {})[g.verificationStatus] = g._count._all;
    return { items, countsBySpecialty: counts };
  }

  async reviewDirectoryListing(adminId: string, id: string, decision: 'VERIFIED' | 'UNVERIFIED' | 'REJECTED', reason: string) {
    const current = await this.prisma.directoryListing.findUnique({ where: { id }, select: { id: true, verificationStatus: true } });
    if (!current) throw new NotFoundException('Listing not found');
    return this.prisma.$transaction(async tx => {
      // Only a verification carries who verified it and when; sending a place back to unverified clears both.
      const verified = decision === 'VERIFIED';
      const updated = await tx.directoryListing.update({ where: { id }, data: {
        verificationStatus: decision as VerificationStatus,
        verifiedAt: verified ? new Date() : null,
        verifiedBy: verified ? adminId : null,
      } });
      await tx.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN, action: `DIRECTORY_LISTING_${decision}`,
        entityType: 'DirectoryListing', entityId: id, reason,
        metadata: { platformAdminId: adminId, previousStatus: current.verificationStatus, newStatus: decision },
      } });
      return updated;
    });
  }

  async reviewDoctor(adminId: string, doctorId: string, decision: 'VERIFIED' | 'REJECTED', reason: string) {
    const current = await this.prisma.doctorProfile.findUnique({ where: { id: doctorId }, select: { id: true, verification: true } });
    if (!current) throw new NotFoundException('Doctor profile not found');
    if (!['UNVERIFIED', 'PENDING', 'REJECTED'].includes(current.verification)) {
      throw new BadRequestException('Doctor profile is not in a reviewable state');
    }
    return this.prisma.$transaction(async tx => {
      const updated = await tx.doctorProfile.update({ where: { id: doctorId }, data: { verification: decision as VerificationStatus } });
      await tx.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN, action: `DOCTOR_${decision}`,
        entityType: 'DoctorProfile', entityId: doctorId, reason,
        metadata: { platformAdminId: adminId, previousStatus: current.verification, newStatus: decision },
      } });
      return updated;
    });
  }

  async setBranchActive(adminId: string, organizationId: string, branchId: string, active: boolean, reason: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, organizationId, ...(active ? { organization: { verificationStatus: 'VERIFIED' } } : {}) },
      select: { id: true, isActive: true },
    });
    if (!branch) throw new BadRequestException('Branch not found or organization is not verified');
    return this.prisma.$transaction(async tx => {
      const updated = await tx.branch.update({ where: { id: branchId }, data: { isActive: active } });
      if (!active) await tx.branchService.updateMany({ where: { branchId }, data: { isActive: false } });
      await tx.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN, action: active ? 'BRANCH_ACTIVATED' : 'BRANCH_DEACTIVATED',
        entityType: 'Branch', entityId: branchId, reason, metadata: { platformAdminId: adminId },
      } });
      return updated;
    });
  }

  async setServiceActive(adminId: string, organizationId: string, branchId: string, serviceId: string, active: boolean, reason: string) {
    const offering = await this.prisma.branchService.findFirst({
      where: { id: serviceId, branchId, branch: { organizationId, isActive: true, organization: { verificationStatus: 'VERIFIED' } },
        ...(active ? { OR: [{ doctorId: null }, { doctor: { verification: 'VERIFIED' } }] } : {}) },
      select: { id: true },
    });
    if (!offering) throw new BadRequestException('Service cannot be activated until its branch, organization, and linked doctor are verified');
    return this.prisma.$transaction(async tx => {
      const updated = await tx.branchService.update({ where: { id: serviceId }, data: { isActive: active } });
      await tx.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN, action: active ? 'BRANCH_SERVICE_ACTIVATED' : 'BRANCH_SERVICE_DEACTIVATED',
        entityType: 'BranchService', entityId: serviceId, reason, metadata: { platformAdminId: adminId },
      } });
      return updated;
    });
  }
}
