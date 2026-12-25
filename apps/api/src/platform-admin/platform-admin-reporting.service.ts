import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { AuditActorType, VerificationStatus } from '../generated/prisma/client';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentsService } from '../payments/payments.service';
import { sqlTable } from '../common/db-schema';
import { settleDirectoryClaim } from './directory-claim-outcome';
import { invalidatePublicCache } from '../common/public-cache';

/**
 * What the platform owner looks at and decides: the dashboard and its trends, the audit log, and the review
 * queues for clinics, doctors, places, branches and services.
 *
 * Split out of the same service as the sign-in half. Nothing here reads a password, a TOTP secret or a session
 * token, which is why it can be read on its own.
 */
/** The suffix every "somebody looked at this" row carries. Those are not changes. */
const VIEW_SUFFIX = '_VIEWED';

/** A page of the change log is a screenful; 100 is the most one request will return. */
const AUDIT_PAGE_MAX = 100;

/** An actor as the filter lists them: the key the query takes back, and how many rows it holds. */
type AuditActor = { key: string; kind: string; name: string; detail: string | null; count: number };

/** What the change log was asked for. */
export type AuditQuery = { limit?: number; page?: number; type?: string; actor?: string; q?: string; views?: boolean };

const isUuid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

/** The administrator behind a row: three writers record it three ways, and all three are the same person. */
function adminIdOf(metadata: unknown): string | null {
  const meta = (metadata ?? {}) as Record<string, unknown>;
  if (typeof meta.platformAdminId === 'string') return meta.platformAdminId;
  if (typeof meta.adminId === 'string') return meta.adminId;
  if (typeof meta.by === 'string' && meta.by.startsWith('platform-admin:')) return meta.by.slice('platform-admin:'.length);
  return null;
}

/** The key the person filter takes back for one row. */
function actorKeyOf(row: { actorType: string; actorUserId: string | null; metadata: unknown }): string {
  if (row.actorType === 'SYSTEM') return 'SYSTEM';
  const adminId = adminIdOf(row.metadata);
  if (adminId) return `admin:${adminId}`;
  if (row.actorUserId) return `user:${row.actorUserId}`;
  return row.actorType === 'ADMIN' ? 'ADMIN' : 'USER';
}

/**
 * One filter value as a where clause. An unknown key matches nothing rather than everything: a filter that
 * silently widened would show the owner every change while he believes he is looking at one person's.
 */
function actorWhere(actor: string): Prisma.AuditLogWhereInput | null {
  if (!actor) return null;
  const none: Prisma.AuditLogWhereInput = { entityType: '__none__' };
  if (actor === 'SYSTEM') return { actorType: 'SYSTEM' };
  if (actor.startsWith('admin:')) {
    const id = actor.slice('admin:'.length);
    if (!isUuid(id)) return none;
    return {
      actorType: 'ADMIN',
      OR: [
        { metadata: { path: ['platformAdminId'], equals: id } },
        { metadata: { path: ['adminId'], equals: id } },
        { metadata: { path: ['by'], equals: `platform-admin:${id}` } },
      ],
    };
  }
  if (actor.startsWith('user:')) {
    const id = actor.slice('user:'.length);
    return isUuid(id) ? { actorUserId: id } : none;
  }
  return none;
}

@Injectable()
export class PlatformAdminReportingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
  ) {}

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
    const appt = (gte: Date, lt?: Date) => ({
      OR: [
        { confirmedStartAt: { gte, ...(lt ? { lt } : {}) } },
        { confirmedStartAt: null, preferredStartAt: { gte, ...(lt ? { lt } : {}) } },
      ],
    });
    const inWindow = appt(start, tomorrowStart);
    const [
      orgByStatus,
      bookingByStatus,
      bySource,
      todayCount,
      upcoming,
      madeInWindow,
      newOrgs,
      users,
      listings,
      activeBranches,
      topServices,
    ] = await Promise.all([
      this.prisma.organization.groupBy({ by: ['verificationStatus'], _count: { _all: true } }),
      this.prisma.booking.groupBy({ by: ['status'], where: inWindow, _count: { _all: true } }),
      this.prisma.booking.groupBy({ by: ['source'], where: inWindow, _count: { _all: true } }),
      this.prisma.booking.count({ where: appt(todayStart, tomorrowStart) }),
      this.prisma.booking.count({
        where: { AND: [appt(tomorrowStart), { status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] } }] },
      }),
      this.prisma.booking.count({ where: { createdAt: { gte: since } } }),
      this.prisma.organization.count({ where: { createdAt: { gte: since } } }),
      this.prisma.user.count({ where: { createdAt: { gte: since } } }),
      this.prisma.directoryListing.count(),
      this.prisma.branch.count({ where: { isActive: true } }),
      this.prisma.booking.groupBy({
        by: ['branchServiceId'],
        where: inWindow,
        _count: { _all: true },
        orderBy: { _count: { branchServiceId: 'desc' } },
        take: 5,
      }),
    ]);
    const perDayRows = await this.prisma.$queryRaw<
      Array<{ day: string; n: number }>
    >`SELECT to_char(COALESCE(confirmed_start_at, preferred_start_at) AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS day, count(*)::int AS n FROM ${Prisma.raw(sqlTable('bookings'))} WHERE COALESCE(confirmed_start_at, preferred_start_at) >= ${start} AND COALESCE(confirmed_start_at, preferred_start_at) < ${tomorrowStart} GROUP BY 1`;
    const perDay = new Map(perDayRows.map((r) => [r.day, Number(r.n)]));
    const daily = Array.from({ length: d }, (_, i) => {
      const date = cairoDay(Date.now() - (d - 1 - i) * 86400_000);
      return { date, bookings: perDay.get(date) ?? 0 };
    });
    const names = await this.prisma.branchService.findMany({
      where: { id: { in: topServices.map((t) => t.branchServiceId) } },
      select: { id: true, medicalService: { select: { nameAr: true } } },
    });
    const nm = new Map(names.map((n) => [n.id, n.medicalService.nameAr]));
    const st = Object.fromEntries(bookingByStatus.map((b) => [b.status, b._count._all])) as Record<string, number>;
    const total = Object.values(st).reduce((a, b) => a + b, 0);
    const closed = (st.COMPLETED ?? 0) + (st.NO_SHOW ?? 0);
    return {
      days: d,
      daily,
      window: { from: fromKey, to: todayKey, basis: 'APPOINTMENT_DATE', timeZone: 'Africa/Cairo' },
      clinicsByStatus: Object.fromEntries(orgByStatus.map((o) => [o.verificationStatus, o._count._all])),
      activeBranches,
      directoryListings: listings,
      newClinics: newOrgs,
      newAccounts: users,
      bookings: {
        total,
        today: todayCount,
        upcoming,
        madeInWindow,
        byStatus: st,
        bySource: Object.fromEntries(bySource.map((b) => [b.source, b._count._all])),
      },
      rates: {
        noShowPct: closed ? Math.round(((st.NO_SHOW ?? 0) / closed) * 100) : null,
        cancelPct: total ? Math.round(((st.CANCELLED ?? 0) / total) * 100) : null,
      },
      topServices: topServices.map((t) => ({ name: nm.get(t.branchServiceId) ?? '', bookings: t._count._all })),
    };
  }

  /**
   * The change log, as its owner reads it: newest first, filterable by what it touched and by who did it,
   * searchable by name, and with one entry readable in full.
   *
   * The list carries no metadata (it can hold a phone number or a name), so a page of rows stays small and says
   * only what a reviewer needs to pick a row: what happened, who did it, when, and the thing it touched by name
   * rather than by UUID. `auditEntry` is the one place metadata is read.
   */
  async auditLog(params: AuditQuery = {}) {
    const take = Math.min(Math.max(Math.floor(Number(params.limit)) || 50, 1), AUDIT_PAGE_MAX);
    const page = Math.min(Math.max(Math.floor(Number(params.page)) || 1, 1), 500);
    const type = (params.type ?? '').trim().slice(0, 80);
    const actor = (params.actor ?? '').trim().slice(0, 80);
    const q = (params.q ?? '').trim().slice(0, 120);
    // An owner opens this to see what changed, not who looked: the view rows ("opened the day's bookings", "opened
    // analytics") are the same table and would otherwise fill the top of every page.
    const includeViews = params.views === true;

    const and: Prisma.AuditLogWhereInput[] = [];
    if (!includeViews) and.push({ action: { not: { endsWith: VIEW_SUFFIX } } });
    if (type) and.push({ entityType: type });
    const byActor = actorWhere(actor);
    if (byActor) and.push(byActor);
    if (q) {
      // A name the owner types is how he looks for a change: "عيادة النور" has to find every row that touched it,
      // and those rows only hold the id. The names are resolved first, then the ids are searched.
      const named = await this.entityIdsNamed(q);
      and.push({
        OR: [
          { action: { contains: q, mode: 'insensitive' } },
          { reason: { contains: q, mode: 'insensitive' } },
          { entityId: { equals: q } },
          ...(named.length ? [{ entityId: { in: named } }] : []),
        ],
      });
    }
    const where: Prisma.AuditLogWhereInput = and.length ? { AND: and } : {};
    const [total, rows, filters] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * take,
        take,
        select: {
          id: true,
          action: true,
          actorType: true,
          actorUserId: true,
          entityType: true,
          entityId: true,
          reason: true,
          createdAt: true,
          metadata: true,
        },
      }),
      this.auditFacets(where, includeViews),
    ]);
    const [actorOf, labels] = await Promise.all([this.actorNames(rows), this.entityLabels(rows)]);
    const entries = rows.map((row) => {
      const who = actorOf(row);
      return {
        id: row.id,
        action: row.action,
        actorType: row.actorType,
        actorKey: actorKeyOf(row),
        actorName: who.name,
        actorDetail: who.detail,
        entityType: row.entityType,
        entityId: row.entityId,
        entityLabel: labels.get(row.entityId) ?? null,
        reason: row.reason,
        createdAt: row.createdAt,
      };
    });
    return { entries, total, page, pageSize: take, pages: Math.max(1, Math.ceil(total / take)), filters };
  }

  /** One entry in full, metadata included: this is what "what changed" means for the row that was opened. */
  async auditEntry(id: string) {
    const row = await this.prisma.auditLog.findUnique({
      where: { id },
      select: {
        id: true,
        action: true,
        actorType: true,
        actorUserId: true,
        entityType: true,
        entityId: true,
        reason: true,
        createdAt: true,
        metadata: true,
      },
    });
    if (!row) throw new NotFoundException({ code: 'ADMIN_AUDIT_ENTRY_NOT_FOUND', message: 'Audit entry not found' });
    const [actorOf, labels] = await Promise.all([this.actorNames([row]), this.entityLabels([row])]);
    const who = actorOf(row);
    return {
      id: row.id,
      action: row.action,
      actorType: row.actorType,
      actorKey: actorKeyOf(row),
      actorName: who.name,
      actorDetail: who.detail,
      entityType: row.entityType,
      entityId: row.entityId,
      entityLabel: labels.get(row.entityId) ?? null,
      reason: row.reason,
      createdAt: row.createdAt,
      metadata: row.metadata,
    };
  }

  /** The two lists the filters are built from, with how much each one holds. Nothing with a count of zero is sent. */
  private async auditFacets(where: Prisma.AuditLogWhereInput, includeViews: boolean) {
    // The counts describe the rows the filters are looking at, so a list of types never offers one whose only rows
    // are the views that are currently hidden.
    const viewClause = includeViews ? Prisma.empty : Prisma.sql`AND RIGHT(action, 7) <> '_VIEWED'`;
    const [typeRows, actorRows, adminRows] = await Promise.all([
      this.prisma.auditLog.groupBy({ by: ['entityType'], where, _count: { _all: true } }),
      this.prisma.auditLog.groupBy({ by: ['actorType', 'actorUserId'], where, _count: { _all: true } }),
      this.prisma.$queryRaw<
        Array<{ id: string | null; n: number }>
      >`SELECT COALESCE(metadata->>'platformAdminId', metadata->>'adminId', substring(metadata->>'by' from 16)) AS id, count(*)::int AS n FROM ${Prisma.raw(sqlTable('audit_logs'))} WHERE actor_type = 'ADMIN' ${viewClause} GROUP BY 1`,
    ]);
    const userIds = actorRows.map((r) => r.actorUserId).filter((id): id is string => !!id && isUuid(id));
    const adminIds = adminRows.map((r) => r.id).filter((id): id is string => !!id && isUuid(id));
    const [users, admins] = await Promise.all([
      userIds.length
        ? this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, displayName: true, email: true } })
        : Promise.resolve([] as Array<{ id: string; displayName: string; email: string | null }>),
      adminIds.length
        ? this.prisma.platformAdmin.findMany({ where: { id: { in: adminIds } }, select: { id: true, displayName: true, email: true } })
        : Promise.resolve([] as Array<{ id: string; displayName: string; email: string }>),
    ]);
    const userById = new Map(users.map((u) => [u.id, u]));
    const adminById = new Map(admins.map((a) => [a.id, a]));
    const actors: AuditActor[] = [];
    for (const r of actorRows) {
      if (r.actorType === 'SYSTEM') {
        actors.push({ key: 'SYSTEM', kind: 'SYSTEM', name: 'النظام', detail: null, count: r._count._all });
        continue;
      }
      if (r.actorType !== 'USER' || !r.actorUserId) continue;
      const u = userById.get(r.actorUserId);
      actors.push({
        key: `user:${r.actorUserId}`,
        kind: 'USER',
        name: u?.displayName ?? 'حساب محذوف',
        detail: u?.email ?? null,
        count: r._count._all,
      });
    }
    for (const r of adminRows) {
      if (!r.id || !isUuid(r.id)) continue;
      const a = adminById.get(r.id);
      actors.push({
        key: `admin:${r.id}`,
        kind: 'ADMIN',
        name: a?.displayName ?? 'إدارة المنصة',
        detail: a?.email ?? null,
        count: Number(r.n),
      });
    }
    actors.sort((a, b) => b.count - a.count);
    const types = typeRows.map((t) => ({ type: t.entityType, count: t._count._all })).sort((a, b) => b.count - a.count);
    return { types, actors };
  }

  /** The ids of the things an owner may type the name of, so searching a name finds the rows that touched it. */
  private async entityIdsNamed(q: string): Promise<string[]> {
    const has = { contains: q, mode: 'insensitive' as const };
    const pick = { id: true } as const;
    const [organizations, branches, doctors, services, listings, specialties, users, admins] = await Promise.all([
      this.prisma.organization.findMany({ where: { name: has }, select: pick, take: 50 }),
      this.prisma.branch.findMany({ where: { name: has }, select: pick, take: 50 }),
      this.prisma.doctorProfile.findMany({ where: { fullName: has }, select: pick, take: 50 }),
      this.prisma.medicalService.findMany({ where: { nameAr: has }, select: pick, take: 50 }),
      this.prisma.directoryListing.findMany({ where: { nameAr: has }, select: pick, take: 50 }),
      this.prisma.specialty.findMany({ where: { nameAr: has }, select: pick, take: 50 }),
      this.prisma.user.findMany({ where: { displayName: has }, select: pick, take: 50 }),
      this.prisma.platformAdmin.findMany({ where: { displayName: has }, select: pick, take: 50 }),
    ]);
    return [
      ...new Set(
        [...organizations, ...branches, ...doctors, ...services, ...listings, ...specialties, ...users, ...admins].map((r) => r.id),
      ),
    ].slice(0, 200);
  }

  /** What each row touched, by name: an owner reads "عيادة النور", not a UUID. */
  private async entityLabels(rows: Array<{ entityType: string; entityId: string }>) {
    const out = new Map<string, string>();
    const idsOf = (...types: string[]) =>
      [...new Set(rows.filter((r) => types.includes(r.entityType)).map((r) => r.entityId))].filter(isUuid);
    const jobs: Array<Promise<void>> = [];
    const orgIds = idsOf('Organization', 'ORGANIZATION');
    if (orgIds.length)
      jobs.push(
        this.prisma.organization.findMany({ where: { id: { in: orgIds } }, select: { id: true, name: true } }).then((list) => {
          for (const o of list) out.set(o.id, o.name);
        }),
      );
    const branchIds = idsOf('Branch', 'BRANCH');
    if (branchIds.length)
      jobs.push(
        this.prisma.branch
          .findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true, organization: { select: { name: true } } } })
          .then((list) => {
            for (const b of list) out.set(b.id, `${b.name} · ${b.organization.name}`);
          }),
      );
    const serviceIds = idsOf('MedicalService');
    if (serviceIds.length)
      jobs.push(
        this.prisma.medicalService.findMany({ where: { id: { in: serviceIds } }, select: { id: true, nameAr: true } }).then((list) => {
          for (const s of list) out.set(s.id, s.nameAr);
        }),
      );
    const offeringIds = idsOf('BranchService', 'BRANCH_SERVICE');
    if (offeringIds.length)
      jobs.push(
        this.prisma.branchService
          .findMany({
            where: { id: { in: offeringIds } },
            select: { id: true, medicalService: { select: { nameAr: true } }, branch: { select: { name: true } } },
          })
          .then((list) => {
            for (const s of list) out.set(s.id, `${s.medicalService.nameAr} · ${s.branch.name}`);
          }),
      );
    const doctorIds = idsOf('DoctorProfile', 'DOCTOR_PROFILE');
    if (doctorIds.length)
      jobs.push(
        this.prisma.doctorProfile.findMany({ where: { id: { in: doctorIds } }, select: { id: true, fullName: true } }).then((list) => {
          for (const d of list) out.set(d.id, d.fullName);
        }),
      );
    const specialtyIds = idsOf('Specialty', 'SPECIALTY');
    if (specialtyIds.length)
      jobs.push(
        this.prisma.specialty.findMany({ where: { id: { in: specialtyIds } }, select: { id: true, nameAr: true } }).then((list) => {
          for (const s of list) out.set(s.id, s.nameAr);
        }),
      );
    const listingIds = idsOf('DirectoryListing', 'DIRECTORY_LISTING');
    if (listingIds.length)
      jobs.push(
        this.prisma.directoryListing.findMany({ where: { id: { in: listingIds } }, select: { id: true, nameAr: true } }).then((list) => {
          for (const l of list) out.set(l.id, l.nameAr);
        }),
      );
    const bookingIds = idsOf('Booking', 'BOOKING');
    if (bookingIds.length)
      jobs.push(
        this.prisma.booking.findMany({ where: { id: { in: bookingIds } }, select: { id: true, publicReference: true } }).then((list) => {
          for (const b of list) out.set(b.id, b.publicReference);
        }),
      );
    const userIds = idsOf('User', 'USER');
    if (userIds.length)
      jobs.push(
        this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, displayName: true } }).then((list) => {
          for (const u of list) out.set(u.id, u.displayName);
        }),
      );
    const adminIds = idsOf('PlatformAdmin');
    if (adminIds.length)
      jobs.push(
        this.prisma.platformAdmin.findMany({ where: { id: { in: adminIds } }, select: { id: true, displayName: true } }).then((list) => {
          for (const a of list) out.set(a.id, a.displayName);
        }),
      );
    const villageIds = idsOf('Village', 'VILLAGE');
    if (villageIds.length)
      jobs.push(
        this.prisma.village.findMany({ where: { id: { in: villageIds } }, select: { id: true, nameAr: true } }).then((list) => {
          for (const v of list) out.set(v.id, v.nameAr);
        }),
      );
    const districtIds = idsOf('District', 'DISTRICT');
    if (districtIds.length)
      jobs.push(
        this.prisma.district.findMany({ where: { id: { in: districtIds } }, select: { id: true, nameAr: true } }).then((list) => {
          for (const d of list) out.set(d.id, d.nameAr);
        }),
      );
    const govIds = idsOf('Governorate', 'GOVERNORATE');
    if (govIds.length)
      jobs.push(
        this.prisma.governorate.findMany({ where: { id: { in: govIds } }, select: { id: true, nameAr: true } }).then((list) => {
          for (const g of list) out.set(g.id, g.nameAr);
        }),
      );
    const adIds = idsOf('AdSlot');
    if (adIds.length)
      jobs.push(
        this.prisma.adSlot.findMany({ where: { id: { in: adIds } }, select: { id: true, titleAr: true } }).then((list) => {
          for (const a of list) out.set(a.id, a.titleAr);
        }),
      );
    const messageIds = idsOf('InboundMessage');
    if (messageIds.length)
      jobs.push(
        this.prisma.inboundMessage
          .findMany({ where: { id: { in: messageIds } }, select: { id: true, name: true, kind: true } })
          .then((list) => {
            for (const m of list) out.set(m.id, `${m.name} · ${m.kind}`);
          }),
      );
    const membershipIds = idsOf('OrganizationMembership');
    if (membershipIds.length)
      jobs.push(
        this.prisma.organizationMembership
          .findMany({
            where: { id: { in: membershipIds } },
            select: { id: true, user: { select: { displayName: true } }, organization: { select: { name: true } } },
          })
          .then((list) => {
            for (const m of list) out.set(m.id, `${m.user.displayName} · ${m.organization.name}`);
          }),
      );
    await Promise.all(jobs);
    return out;
  }

  /** Who each row's actor is, from the three shapes an audit row records it in. */
  private async actorNames(rows: Array<{ actorType: string; actorUserId: string | null; metadata: unknown }>) {
    const adminIds = new Set<string>();
    const userIds = new Set<string>();
    for (const r of rows) {
      const adminId = adminIdOf(r.metadata);
      if (adminId) adminIds.add(adminId);
      if (r.actorUserId && isUuid(r.actorUserId)) userIds.add(r.actorUserId);
    }
    const [admins, users] = await Promise.all([
      adminIds.size
        ? this.prisma.platformAdmin.findMany({ where: { id: { in: [...adminIds] } }, select: { id: true, displayName: true, email: true } })
        : Promise.resolve([] as Array<{ id: string; displayName: string; email: string }>),
      userIds.size
        ? this.prisma.user.findMany({
            where: { id: { in: [...userIds] } },
            select: { id: true, displayName: true, email: true, phone: true },
          })
        : Promise.resolve([] as Array<{ id: string; displayName: string; email: string | null; phone: string | null }>),
    ]);
    const adminById = new Map(admins.map((a) => [a.id, a]));
    const userById = new Map(users.map((u) => [u.id, u]));
    return (row: { actorType: string; actorUserId: string | null; metadata: unknown }) => {
      if (row.actorType === 'SYSTEM') return { name: 'النظام', detail: null as string | null };
      const adminId = adminIdOf(row.metadata);
      if (adminId) {
        const a = adminById.get(adminId);
        return { name: a?.displayName ?? 'إدارة المنصة', detail: a?.email ?? null };
      }
      if (row.actorUserId) {
        const u = userById.get(row.actorUserId);
        return { name: u?.displayName ?? 'حساب محذوف', detail: u?.email ?? u?.phone ?? null };
      }
      return { name: row.actorType === 'ADMIN' ? 'إدارة المنصة' : 'حساب محذوف', detail: null as string | null };
    };
  }

  async reviewQueues() {
    const [organizations, doctors] = await Promise.all([
      this.prisma.organization.findMany({
        where: { verificationStatus: { in: ['UNVERIFIED', 'PENDING'] } },
        orderBy: { createdAt: 'asc' },
        take: 100,
        select: {
          id: true,
          name: true,
          type: true,
          verificationStatus: true,
          createdAt: true,
          branches: { select: { id: true, name: true, addressLine: true, village: { select: { nameAr: true } } } },
        },
      }),
      this.prisma.doctorProfile.findMany({
        where: { verification: { in: ['UNVERIFIED', 'PENDING'] } },
        orderBy: { fullName: 'asc' },
        take: 100,
        select: {
          id: true,
          fullName: true,
          professionalBio: true,
          credentialRef: true,
          verification: true,
          specialties: { select: { specialty: { select: { nameAr: true } } } },
          organizationLinks: {
            where: { isActive: true },
            select: {
              branch: { select: { id: true, name: true, organization: { select: { id: true, name: true, verificationStatus: true } } } },
            },
          },
        },
      }),
    ]);
    return { organizations, doctors };
  }

  /** Branches with their services so an admin can activate or deactivate them. Inactive first. */
  async branchCatalog(filter: 'all' | 'inactive') {
    const where = filter === 'inactive' ? { OR: [{ isActive: false }, { services: { some: { isActive: false } } }] } : {};
    const branches = await this.prisma.branch.findMany({
      where,
      orderBy: [{ isActive: 'asc' }, { name: 'asc' }],
      take: 100,
      select: {
        id: true,
        name: true,
        addressLine: true,
        isActive: true,
        village: { select: { nameAr: true } },
        organization: { select: { id: true, name: true, verificationStatus: true } },
        services: {
          orderBy: { isActive: 'asc' },
          select: {
            id: true,
            isActive: true,
            bookingMode: true,
            medicalService: { select: { nameAr: true } },
            doctor: { select: { fullName: true, verification: true } },
          },
        },
      },
    });
    return {
      branches: branches.map((b) => ({
        ...b,
        canActivate: b.organization.verificationStatus === 'VERIFIED',
        services: b.services.map((sv) => ({
          ...sv,
          canActivate:
            b.isActive && b.organization.verificationStatus === 'VERIFIED' && (!sv.doctor || sv.doctor.verification === 'VERIFIED'),
        })),
      })),
    };
  }

  async reviewOrganization(adminId: string, organizationId: string, decision: 'VERIFIED' | 'REJECTED', reason: string) {
    const current = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, verificationStatus: true },
    });
    if (!current) throw new NotFoundException({ code: 'ORG_NOT_FOUND', message: 'Organization not found' });
    if (!['UNVERIFIED', 'PENDING', 'REJECTED'].includes(current.verificationStatus)) {
      throw new BadRequestException({
        code: 'ADMIN_ORGANIZATION_IS_NOT_IN_A_REVIEWABLE',
        message: 'Organization is not in a reviewable state',
      });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.organization.update({
        where: { id: organizationId },
        data: {
          verificationStatus: decision as VerificationStatus,
          verifiedAt: decision === 'VERIFIED' ? new Date() : null,
          lastReviewedAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: `ORGANIZATION_${decision}`,
          entityType: 'Organization',
          entityId: organizationId,
          reason,
          metadata: { platformAdminId: adminId, previousStatus: current.verificationStatus, newStatus: decision },
        },
      });
      // Approving an organisation that claimed a directory place is what puts that place on its page.
      await settleDirectoryClaim(tx, organizationId, decision, { type: 'ADMIN', id: adminId, reason });
      return updated;
    });
  }

  /** Verified clinics with where their online payments go. Only an admin can set PLATFORM. No keys are returned. */
  async paymentDestinations() {
    const orgs = await this.prisma.organization.findMany({
      where: { verificationStatus: 'VERIFIED' },
      orderBy: { name: 'asc' },
      take: 200,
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
    const where =
      status && ['UNVERIFIED', 'VERIFIED', 'REJECTED'].includes(status) ? { verificationStatus: status as VerificationStatus } : {};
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
    if (!current) throw new NotFoundException({ code: 'ADMIN_LISTING_NOT_FOUND', message: 'Listing not found' });
    const reviewed = await this.prisma.$transaction(async (tx) => {
      // Only a verification carries who verified it and when; sending a place back to unverified clears both.
      const verified = decision === 'VERIFIED';
      const updated = await tx.directoryListing.update({
        where: { id },
        data: {
          verificationStatus: decision as VerificationStatus,
          verifiedAt: verified ? new Date() : null,
          verifiedBy: verified ? adminId : null,
          // A rejected place leaves the public pages with the decision that rejected it. The visibility switch brings it
          // back if he changes his mind, and the rejection stays on the record either way.
          ...(decision === 'REJECTED' ? { isPublished: false } : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: `DIRECTORY_LISTING_${decision}`,
          entityType: 'DirectoryListing',
          entityId: id,
          reason,
          metadata: { platformAdminId: adminId, previousStatus: current.verificationStatus, newStatus: decision },
        },
      });
      return updated;
    });
    // A place that was just confirmed (or sent back for review) is live on the directory the moment this returns.
    invalidatePublicCache();
    return reviewed;
  }

  async reviewDoctor(adminId: string, doctorId: string, decision: 'VERIFIED' | 'REJECTED', reason: string) {
    const current = await this.prisma.doctorProfile.findUnique({ where: { id: doctorId }, select: { id: true, verification: true } });
    if (!current) throw new NotFoundException({ code: 'ADMIN_DOCTOR_PROFILE_NOT_FOUND', message: 'Doctor profile not found' });
    if (!['UNVERIFIED', 'PENDING', 'REJECTED'].includes(current.verification)) {
      throw new BadRequestException({ code: 'ADMIN_DOCTOR_PROFILE_IS_NOT_IN_A', message: 'Doctor profile is not in a reviewable state' });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.doctorProfile.update({ where: { id: doctorId }, data: { verification: decision as VerificationStatus } });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: `DOCTOR_${decision}`,
          entityType: 'DoctorProfile',
          entityId: doctorId,
          reason,
          metadata: { platformAdminId: adminId, previousStatus: current.verification, newStatus: decision },
        },
      });
      return updated;
    });
  }

  async setBranchActive(adminId: string, organizationId: string, branchId: string, active: boolean, reason: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, organizationId, ...(active ? { organization: { verificationStatus: 'VERIFIED' } } : {}) },
      select: { id: true, isActive: true },
    });
    if (!branch)
      throw new BadRequestException({
        code: 'ADMIN_BRANCH_NOT_FOUND_OR_ORGANIZATION_IS',
        message: 'Branch not found or organization is not verified',
      });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.branch.update({ where: { id: branchId }, data: { isActive: active } });
      if (!active) await tx.branchService.updateMany({ where: { branchId }, data: { isActive: false } });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: active ? 'BRANCH_ACTIVATED' : 'BRANCH_DEACTIVATED',
          entityType: 'Branch',
          entityId: branchId,
          reason,
          metadata: { platformAdminId: adminId },
        },
      });
      return updated;
    });
  }

  async setServiceActive(adminId: string, organizationId: string, branchId: string, serviceId: string, active: boolean, reason: string) {
    const offering = await this.prisma.branchService.findFirst({
      where: {
        id: serviceId,
        branchId,
        branch: { organizationId, isActive: true, organization: { verificationStatus: 'VERIFIED' } },
        ...(active ? { OR: [{ doctorId: null }, { doctor: { verification: 'VERIFIED' } }] } : {}),
      },
      select: { id: true },
    });
    if (!offering)
      throw new BadRequestException({
        code: 'ADMIN_SERVICE_CANNOT_BE_ACTIVATED_UNTIL_ITS',
        message: 'Service cannot be activated until its branch, organization, and linked doctor are verified',
      });
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.branchService.update({ where: { id: serviceId }, data: { isActive: active } });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: active ? 'BRANCH_SERVICE_ACTIVATED' : 'BRANCH_SERVICE_DEACTIVATED',
          entityType: 'BranchService',
          entityId: serviceId,
          reason,
          metadata: { platformAdminId: adminId },
        },
      });
      return updated;
    });
  }
}
