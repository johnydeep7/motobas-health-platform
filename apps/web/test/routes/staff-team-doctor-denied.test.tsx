import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import TeamPage from '../../app/staff/team/page';
import { mockFetch } from '../helpers/fetch';

/**
 * A doctor who opens «فريق العمل» is told the screen is for the owner or the manager. That message used to be the only
 * thing that changed: the page still drew the member list and the add-member form underneath it, so a doctor was shown
 * a form whose submit the server refuses. The screen has to look closed, not just say it is.
 */
const me = (role: string) => ({
  body: { csrfToken: 'c', user: { memberships: [{ organizationId: 'o1', branchId: null, role, organization: { name: 'عيادة د.مني' } }] } },
});

describe('the team screen is closed to anyone who cannot manage the place', () => {
  it('shows the doctor the reason and no add-member form', async () => {
    mockFetch((url) => (url.includes('/auth/me') ? me('DOCTOR') : undefined));
    render(<TeamPage />);
    await waitFor(() => expect(screen.getByText('الشاشة دي لصاحب المنشأة أو المدير بس.')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'إضافة للفريق' })).toBeNull();
    expect(screen.queryByLabelText('كلمة مرور مؤقتة')).toBeNull();
    expect(screen.getByRole('link', { name: 'رجوع للحجوزات' })).toBeTruthy();
  });

  it('still gives an owner the form', async () => {
    mockFetch((url) => {
      if (url.includes('/auth/me')) return me('OWNER');
      if (url.includes('/members')) return { body: [] };
      return undefined;
    });
    render(<TeamPage />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'إضافة للفريق' })).toBeTruthy());
    expect(screen.queryByText('الشاشة دي لصاحب المنشأة أو المدير بس.')).toBeNull();
  });
});
