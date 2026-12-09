import { HttpException, HttpStatus, Injectable, UnauthorizedException, BadRequestException, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { AuditActorType, VerificationStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentsService } from '../payments/payments.service';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const SESSION_HOURS = 4;
const MAX_FAILED_LOGINS = 10;
const LOCKOUT_MS = 15 * 60_000;

// Real argon2 hash of a random string, only used to burn the same CPU time as a real check.
const DUMMY_HASH = argon2.hash(randomBytes(16).toString('hex'));

@Injectable()
export class PlatformAdminService {
  constructor(private readonly prisma: PrismaService, private readonly payments: PaymentsService) {}

  /**
   * Per-account brute-force guard. The IP limit in main.ts can be reset by a caller that changes its address, and the
   * administrator account is the one password that opens every clinic's data, so the account counts its own failures
   * the same way a clinic login does.
   */
  private readonly failedLogins = new Map<string, { count: number; resetAt: number }>();

  private assertNotLocked(key: string) {
    const e = this.failedLogins.get(key);
    if (e && e.resetAt <= Date.now()) this.failedLogins.delete(key);
    else if (e && e.count >= MAX_FAILED_LOGINS) throw new HttpException('Too many failed attempts; retry later', HttpStatus.TOO_MANY_REQUESTS);
  }

  private noteFailure(key: string) {
    if (this.failedLogins.size > 1000) this.failedLogins.clear();
    const e = this.failedLogins.get(key);
    if (!e || e.resetAt <= Date.now()) this.failedLogins.set(key, { count: 1, resetAt: Date.now() + LOCKOUT_MS });
    else e.count += 1;
  }

  async login(email: string, password: string) {
    const lockKey = email.trim().toLowerCase();
    this.assertNotLocked(lockKey);
    const admin = await this.prisma.platformAdmin.findUnique({ where: { email: lockKey } });
    const verified = admin && admin.status === 'ACTIVE' ? await argon2.verify(admin.passwordHash, password).catch(() => false) : false;
    if (!verified || !admin) {
      // Burn the same CPU time when no administrator has that address, so the reply does not say which addresses exist.
      if (!admin) await argon2.verify(await DUMMY_HASH, password).catch(() => false);
      this.noteFailure(lockKey);
      throw new UnauthorizedException('Invalid administrator credentials');
    }
    this.failedLogins.delete(lockKey);
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000);
    await this.prisma.platformAdminSession.create({ data: { adminId: admin.id, tokenHash: digest(token), expiresAt } });
    return { token, expiresAt, admin: { id: admin.id, email: admin.email, displayName: admin.displayName } };
  }

  async logout(token?: string) {
    if (token) await this.prisma.platformAdminSession.updateMany({
      where: { tokenHash: digest(token), revokedAt: null }, data: { revokedAt: new Date() },
    });
  }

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
    const since = new Date(Date.now() - d * 86400_000);
    const todayStart = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }) + 'T00:00:00+02:00');
    const [orgByStatus, bookingByStatus, bySource, todayCount, newOrgs, users, listings, activeBranches, topServices] = await Promise.all([
      this.prisma.organization.groupBy({ by: ['verificationStatus'], _count: { _all: true } }),
      this.prisma.booking.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
      this.prisma.booking.groupBy({ by: ['source'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
      this.prisma.booking.count({ where: { createdAt: { gte: todayStart } } }),
      this.prisma.organization.count({ where: { createdAt: { gte: since } } }),
      this.prisma.user.count({ where: { createdAt: { gte: since } } }),
      this.prisma.directoryListing.count(),
      this.prisma.branch.count({ where: { isActive: true } }),
      this.prisma.booking.groupBy({ by: ['branchServiceId'], where: { createdAt: { gte: since } }, _count: { _all: true }, orderBy: { _count: { branchServiceId: 'desc' } }, take: 5 }),
    ]);
    const perDayRows = await this.prisma.$queryRaw<Array<{ day: string; n: number }>>`SELECT to_char(created_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS day, count(*)::int AS n FROM bookings WHERE created_at >= ${since} GROUP BY 1`;
    const perDay = new Map(perDayRows.map((r) => [r.day, Number(r.n)]));
    const daily = Array.from({ length: d }, (_, i) => { const date = new Date(Date.now() - (d - 1 - i) * 86400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }); return { date, bookings: perDay.get(date) ?? 0 }; });
    const names = await this.prisma.branchService.findMany({ where: { id: { in: topServices.map((t) => t.branchServiceId) } }, select: { id: true, medicalService: { select: { nameAr: true } } } });
    const nm = new Map(names.map((n) => [n.id, n.medicalService.nameAr]));
    const st = Object.fromEntries(bookingByStatus.map((b) => [b.status, b._count._all])) as Record<string, number>;
    const total = Object.values(st).reduce((a, b) => a + b, 0);
    const closed = (st.COMPLETED ?? 0) + (st.NO_SHOW ?? 0);
    return {
      days: d, daily,
      clinicsByStatus: Object.fromEntries(orgByStatus.map((o) => [o.verificationStatus, o._count._all])),
      activeBranches, directoryListings: listings, newClinics: newOrgs, newAccounts: users,
      bookings: { total, today: todayCount, byStatus: st, bySource: Object.fromEntries(bySource.map((b) => [b.source, b._count._all])) },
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
