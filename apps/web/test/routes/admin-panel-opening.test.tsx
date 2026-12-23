import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { adminPanelFetch, ADMIN_PLACES } from '../helpers/admin-panel';
import { urls } from '../helpers/fetch';

/**
 * The panel's opening state comes back in one request.
 *
 * On the free instance seven requests cost most of a second more than the one that carries the same answers, so the
 * whole point of this test is the request count: the section must render from the opening answer and must not go and
 * ask for anything the answer already carried.
 */

const org = {
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  verificationStatus: 'VERIFIED',
  paymentDestination: 'CLINIC',
  paymentAccount: null,
  branches: [
    {
      id: 'b1',
      name: 'الفرع الرئيسي',
      addressLine: 'شارع الجمهورية',
      isActive: true,
      village: { id: 'v1', nameAr: 'مطوبس', district: { id: 'd1', nameAr: 'مطوبس' } },
      services: [],
    },
  ],
  _count: { memberships: 2 },
};

const openingAnswer = {
  health: { authenticated: true, admin: { id: 'a1', email: 'admin@example.com', displayName: 'أحمد سعيد' }, csrfToken: 'c' },
  alerts: { security: { tripped: [] }, inbox: { new: 0, latest: null } },
  manage: { organizations: [org], places: ADMIN_PLACES, medicalServices: [], doctors: [] },
};

describe('the panel opens from one answer', () => {
  it('renders the section from the opening answer and asks for nothing it already carries', async () => {
    const api = adminPanelFetch({}, (url) => (url.endsWith('/platform-admin/opening?view=manage') ? { body: openingAnswer } : undefined));
    render(<ManagePage />);

    expect(await screen.findByText('عيادة النور')).toBeInTheDocument();

    const asked = urls(api.calls);
    expect(asked.filter((u) => u.includes('/platform-admin/opening')).length).toBe(1);
    for (const path of [
      '/platform-admin/health',
      '/platform-admin/manage/organizations',
      '/platform-admin/manage/places',
      '/platform-admin/manage/medical-services',
      '/platform-admin/manage/doctors',
      '/platform-admin/security/status',
      '/platform-admin/manage/inbox/unread',
    ]) {
      expect(
        asked.some((u) => u.endsWith(path)),
        `${path} was asked for again`,
      ).toBe(false);
    }
  });

  it('opens the old way when the opening answer does not come', async () => {
    // The session check and the section's own reads are still there, so a panel whose single request failed opens
    // rather than showing nothing.
    const api = adminPanelFetch({ organizations: [org] }, (url) =>
      url.endsWith('/platform-admin/opening?view=manage') ? { status: 503, body: {} } : undefined,
    );
    render(<ManagePage />);

    expect(await screen.findByText('عيادة النور')).toBeInTheDocument();
    const asked = urls(api.calls);
    expect(asked.some((u) => u.endsWith('/platform-admin/health'))).toBe(true);
    expect(asked.some((u) => u.endsWith('/platform-admin/manage/organizations'))).toBe(true);
  });
});
