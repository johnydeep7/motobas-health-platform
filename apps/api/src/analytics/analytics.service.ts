import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { sqlTable } from '../common/db-schema';
import type { TrackEventDto } from './analytics.controller';

/** The counters this service accepts. Anything else in a payload is ignored, exactly as before. */
const COUNTED_TYPES = ['PAGE_VIEW', 'PROVIDER_VIEW', 'CONTACT_TAP', 'ANNOUNCEMENT_VIEW', 'ANNOUNCEMENT_DISMISS', 'ANNOUNCEMENT_CLICK', 'INSTALL_TAP', 'APP_INSTALLED', 'SAVED_BOOKING_OPEN'];

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async track(dto: TrackEventDto) { return this.trackMany([dto]); }

  async trackMany(events: TrackEventDto[]) {
    const rows: Array<{ type: string; source: string; organizationId?: string; directoryListingId?: string; contactKind?: string; detail?: string }> = [];
    for (const e of events) {
      if (!e || !COUNTED_TYPES.includes(e.type)) continue;
      const row: (typeof rows)[number] = { type: e.type, source: e.source === 'APP' ? 'APP' : 'WEBSITE' };
      // The tag is validated for shape by the DTO; nothing free-form and nothing about a person is stored.
      if (e.detail) row.detail = e.detail.slice(0, 80);
      if (e.type === 'CONTACT_TAP') {
        if (!e.contactKind || !['CALL', 'WHATSAPP', 'DIRECTIONS'].includes(e.contactKind)) continue;
        row.contactKind = e.contactKind;
      }
      rows.push(row);
      // Only attach ids that exist, so counters never join to ghosts.
      if (e.organizationId && (await this.prisma.organization.findUnique({ where: { id: e.organizationId }, select: { id: true } }))) row.organizationId = e.organizationId;
      if (e.directoryListingId && (await this.prisma.directoryListing.findUnique({ where: { id: e.directoryListingId }, select: { id: true } }))) row.directoryListingId = e.directoryListingId;
      if ((e.organizationId || e.directoryListingId) && !row.organizationId && !row.directoryListingId) rows.pop();
    }
    if (rows.length) await this.prisma.analyticsEvent.createMany({ data: rows });
    return { recorded: rows.length };
  }

  /** Admin overview: visits, per-provider views and contact taps, plus booking conversion from the bookings table. */
  async stats(days = 30) {
    const d = Math.min(Math.max(Math.floor(days) || 30, 1), 365);
    const since = new Date(Date.now() - d * 86400_000);
    const [byTypeSource, taps, perOrgViews, perOrgTaps, perListing, bookingsBySource, bookingsPerOrg, dailyEvents, dailyBookings] = await Promise.all([
      this.prisma.analyticsEvent.groupBy({ by: ['type', 'source'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
      this.prisma.analyticsEvent.groupBy({ by: ['contactKind'], where: { createdAt: { gte: since }, type: 'CONTACT_TAP' }, _count: { _all: true } }),
      this.prisma.analyticsEvent.groupBy({ by: ['organizationId'], where: { createdAt: { gte: since }, type: 'PROVIDER_VIEW', organizationId: { not: null } }, _count: { _all: true }, orderBy: { _count: { organizationId: 'desc' } }, take: 100 }),
      this.prisma.analyticsEvent.groupBy({ by: ['organizationId', 'contactKind'], where: { createdAt: { gte: since }, type: 'CONTACT_TAP', organizationId: { not: null } }, _count: { _all: true } }),
      this.prisma.analyticsEvent.groupBy({ by: ['directoryListingId'], where: { createdAt: { gte: since }, directoryListingId: { not: null } }, _count: { _all: true }, orderBy: { _count: { directoryListingId: 'desc' } }, take: 100 }),
      this.prisma.booking.groupBy({ by: ['source', 'status'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
      this.prisma.$queryRaw<Array<{ organizationId: string; name: string; bookings: number; confirmed: number }>>`
        SELECT o.id AS "organizationId", o.name AS name, count(b.id)::int AS bookings,
               count(b.id) FILTER (WHERE b.status IN ('CONFIRMED','CHECKED_IN','COMPLETED'))::int AS confirmed
        FROM ${Prisma.raw(sqlTable('bookings'))} b
        JOIN ${Prisma.raw(sqlTable('branch_services'))} bs ON bs.id = b.branch_service_id AND bs.branch_id = b.branch_id
        JOIN ${Prisma.raw(sqlTable('branches'))} br ON br.id = b.branch_id
        JOIN ${Prisma.raw(sqlTable('organizations'))} o ON o.id = br.organization_id
        WHERE b.created_at >= ${since}
        GROUP BY o.id, o.name ORDER BY bookings DESC LIMIT 100`,
      this.prisma.$queryRaw<Array<{ day: string; type: string; n: number }>>`
        SELECT to_char(created_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS day, type, count(*)::int AS n
        FROM ${Prisma.raw(sqlTable('analytics_events'))} WHERE created_at >= ${since} GROUP BY 1, 2`,
      this.prisma.$queryRaw<Array<{ day: string; source: string; n: number }>>`
        SELECT to_char(created_at AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS day, source, count(*)::int AS n
        FROM ${Prisma.raw(sqlTable('bookings'))} WHERE created_at >= ${since} GROUP BY 1, 2`,
    ]);
    const orgIds = [...new Set([...perOrgViews, ...perOrgTaps].map((r) => r.organizationId).filter((x): x is string => !!x))];
    const listingIds = perListing.map((r) => r.directoryListingId).filter((x): x is string => !!x);
    const [orgs, listings] = await Promise.all([
      this.prisma.organization.findMany({ where: { id: { in: orgIds } }, select: { id: true, name: true } }),
      this.prisma.directoryListing.findMany({ where: { id: { in: listingIds } }, select: { id: true, nameAr: true, kind: true, villageNameAr: true } }),
    ]);
    const orgName = new Map(orgs.map((o) => [o.id, o.name]));
    const listingName = new Map(listings.map((l) => [l.id, `${l.nameAr} (${l.villageNameAr})`]));
    const tapByOrg = new Map<string, Record<string, number>>();
    for (const t of perOrgTaps) if (t.organizationId && t.contactKind) (tapByOrg.get(t.organizationId) ?? tapByOrg.set(t.organizationId, {}).get(t.organizationId)!)[t.contactKind] = t._count._all;
    return {
      days: d,
      totals: {
        pageViews: Object.fromEntries(byTypeSource.filter((r) => r.type === 'PAGE_VIEW').map((r) => [r.source, r._count._all])),
        providerViews: Object.fromEntries(byTypeSource.filter((r) => r.type === 'PROVIDER_VIEW').map((r) => [r.source, r._count._all])),
        contactTaps: Object.fromEntries(taps.map((r) => [r.contactKind ?? 'UNKNOWN', r._count._all])),
        bookings: { bySourceStatus: bookingsBySource.map((r) => ({ source: r.source, status: r.status, count: r._count._all })) },
        // The owner's own questions: does the announcement wording work, and does the install prompt land.
        announcements: {
          seen: byTypeSource.filter((r) => r.type === 'ANNOUNCEMENT_VIEW').reduce((n, r) => n + r._count._all, 0),
          dismissed: byTypeSource.filter((r) => r.type === 'ANNOUNCEMENT_DISMISS').reduce((n, r) => n + r._count._all, 0),
          clicked: byTypeSource.filter((r) => r.type === 'ANNOUNCEMENT_CLICK').reduce((n, r) => n + r._count._all, 0),
        },
        installs: {
          tapped: byTypeSource.filter((r) => r.type === 'INSTALL_TAP').reduce((n, r) => n + r._count._all, 0),
          installed: byTypeSource.filter((r) => r.type === 'APP_INSTALLED').reduce((n, r) => n + r._count._all, 0),
        },
        savedBookingOpens: byTypeSource.filter((r) => r.type === 'SAVED_BOOKING_OPEN').reduce((n, r) => n + r._count._all, 0),
      },
      perOrganization: perOrgViews.map((r) => ({
        organizationId: r.organizationId, name: orgName.get(r.organizationId!) ?? r.organizationId, views: r._count._all,
        contactTaps: tapByOrg.get(r.organizationId!) ?? {},
      })),
      perListing: perListing.map((r) => ({ directoryListingId: r.directoryListingId, name: listingName.get(r.directoryListingId!) ?? r.directoryListingId, events: r._count._all })),
      bookingsPerOrganization: bookingsPerOrg,
      daily: { events: dailyEvents, bookings: dailyBookings },
    };
  }
}
