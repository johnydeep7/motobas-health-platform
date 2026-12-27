import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TeamPage from '../../app/staff/team/page';
import { mockFetch } from '../helpers/fetch';

/**
 * «فريق العمل» for the two people it is not for, and the password rule the form used to hide.
 *
 * Reception opened this screen and read «الشاشة دي لصاحب المنشأة أو المدير بس» — a refusal where the day screen was
 * what it needed. And a short temporary password came back as «مقدرناش نضيف العضو», which names neither the field nor
 * the rule: the API wants 12 characters, so the screen says so before it asks.
 */

const replace = vi.fn();
const original = window.location;

const reception = {
  body: {
    csrfToken: 'c',
    user: {
      memberships: [{ organizationId: 'o1', branchId: 'b1', role: 'RECEPTION', organization: { name: 'عيادة د.مني' } }],
    },
  },
};

const owner = {
  body: {
    csrfToken: 'c',
    user: { memberships: [{ organizationId: 'o1', branchId: null, role: 'OWNER', organization: { name: 'عيادة د.مني' } }] },
  },
};

afterEach(() => {
  Object.defineProperty(window, 'location', { value: original, writable: true });
  replace.mockReset();
});

describe('the team screen and reception', () => {
  it('sends reception to the day screen instead of refusing it', async () => {
    Object.defineProperty(window, 'location', { value: { ...original, replace }, writable: true });
    mockFetch((url) => (url.includes('/auth/me') ? reception : undefined));
    render(<TeamPage />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/staff'));
    expect(screen.queryByText('الشاشة دي لصاحب المنشأة أو المدير بس.')).toBeNull();
  });
});

describe('adding a member with a short temporary password', () => {
  it('names the rule before it calls the API', async () => {
    const calls: string[] = [];
    mockFetch((url, init) => {
      if (url.includes('/auth/me')) return owner;
      if (url.includes('/members') && (!init || init.method !== 'POST')) return { body: [] };
      if (url.includes('/members') && init?.method === 'POST') {
        calls.push(url);
        return { body: {} };
      }
      return undefined;
    });
    render(<TeamPage />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'إضافة للفريق' })).toBeTruthy());
    // A manager is not tied to one branch, so the branch rule does not answer first and the password rule is the one
    // the screen is asked about.
    fireEvent.change(screen.getByLabelText('الدور'), { target: { value: 'STAFF' } });
    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: 'new@clinic.test' } });
    fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: 'سارة' } });
    fireEvent.change(screen.getByLabelText('كلمة مرور مؤقتة'), { target: { value: 'قصير' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة للفريق' }));

    await waitFor(() => expect(screen.getByText(/كلمة المرور المؤقتة لازم ١٢ حرف على الأقل/)).toBeInTheDocument());
    expect(calls).toHaveLength(0);
  });
});
