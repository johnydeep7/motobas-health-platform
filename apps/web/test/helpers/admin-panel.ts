import { mockFetch } from './fetch';
import type { SectionCounts } from '../../app/admin/manage/groups';

/**
 * The manage panel's API, stubbed once.
 *
 * The two admin panel test files each carried their own copy of this route table: the same eleven
 * `/platform-admin` routes, in the same order, differing only in which rows the tab under test finds. A route
 * added to the panel had to be added in both copies, and a route that answered `{}` in one file and a row in the
 * other made the two files disagree about what the page sees.
 *
 * A file passes the rows its assertions are about and keeps the per-test override it already had:
 *
 *   const panel = (overrides?: Overrides) => adminPanelFetch({ organizations: [org], users: [] }, overrides);
 *
 * Anything the file does not name answers with an empty body, which is what the copies did for the routes they
 * left out.
 */

export type AdminReply = { status?: number; body?: unknown };
export type AdminOverrides = (url: string, init?: RequestInit) => AdminReply | undefined;

export type AdminRows = {
  organizations?: unknown[];
  places?: unknown;
  medicalServices?: unknown[];
  doctors?: unknown[];
  specialties?: unknown[];
  listings?: unknown;
  payments?: unknown;
  bookings?: unknown;
  analytics?: unknown;
  users?: unknown[];
  audit?: unknown;
  sectionCounts?: SectionCounts;
};

/** Nothing waiting anywhere: the answer the panel reads on a quiet day. */
export const ADMIN_NO_COUNTS: SectionCounts = { inbox: 0, bookings: 0, claims: 0, review: 0 };

/** The governorate tree the places tab reads: one governorate, one district, one village. */
export const ADMIN_PLACES = [
  {
    id: 'g1',
    nameAr: 'كفر الشيخ',
    districts: [{ id: 'd1', nameAr: 'مطوبس', villages: [{ id: 'v1', nameAr: 'مطوبس', _count: { branches: 2 } }] }],
  },
];

/** A change log with nothing in it yet: the shape the screen reads, with no rows and no filters. */
export const ADMIN_AUDIT_EMPTY = { entries: [], total: 0, page: 1, pageSize: 25, pages: 1, filters: { types: [], actors: [] } };

/** An analytics response with no traffic in it, for the tests that open the tab and read its shape. */
export const ADMIN_ANALYTICS_EMPTY = {
  days: 30,
  totals: { pageViews: {}, providerViews: {}, contactTaps: {}, bookings: { bySourceStatus: [] } },
  perOrganization: [],
  perListing: [],
  bookingsPerOrganization: [],
};

export function adminPanelFetch(rows: AdminRows = {}, overrides: AdminOverrides = () => undefined) {
  return mockFetch((url, init) => {
    const override = overrides(url, init);
    if (override) return override;
    if (url.endsWith('/platform-admin/health'))
      return { body: { csrfToken: 'c', admin: { displayName: 'أحمد سعيد', email: 'admin@example.com' } } };
    if (url.endsWith('/platform-admin/manage/organizations')) return { body: rows.organizations ?? [] };
    if (url.endsWith('/platform-admin/manage/places')) return { body: rows.places ?? ADMIN_PLACES };
    if (url.endsWith('/platform-admin/manage/medical-services')) return { body: rows.medicalServices ?? [] };
    if (url.endsWith('/platform-admin/manage/doctors')) return { body: rows.doctors ?? [] };
    if (url.endsWith('/platform-admin/manage/specialties')) return { body: rows.specialties ?? [] };
    if (url.includes('/platform-admin/manage/directory-listings')) return { body: rows.listings ?? { items: [] } };
    if (url.includes('/platform-admin/manage/payments')) return { body: rows.payments ?? { payments: [] } };
    if (url.includes('/platform-admin/manage/bookings')) return { body: rows.bookings ?? { count: 0, bookings: [] } };
    if (url.includes('/platform-admin/manage/analytics')) return { body: rows.analytics ?? ADMIN_ANALYTICS_EMPTY };
    if (url.includes('/platform-admin/audit-log')) return { body: rows.audit ?? ADMIN_AUDIT_EMPTY };
    if (url.includes('/platform-admin/manage/users')) return { body: rows.users ?? [] };
    if (url.endsWith('/platform-admin/manage/section-counts')) return { body: rows.sectionCounts ?? ADMIN_NO_COUNTS };
    return { body: {} };
  });
}
