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

describe('adding a member when the server answers', () => {
  /** Fill the form the way a manager does, then submit it once. */
  const submit = async (password: string) => {
    await waitFor(() => expect(screen.getByRole('button', { name: 'إضافة للفريق' })).toBeTruthy());
    fireEvent.change(screen.getByLabelText('الدور'), { target: { value: 'STAFF' } });
    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: 'new@clinic.test' } });
    fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: 'سارة' } });
    if (password) fireEvent.change(screen.getByLabelText('كلمة مرور مؤقتة'), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة للفريق' }));
  };

  const withReply = (reply: { status?: number; body?: unknown }) => {
    const posted: string[] = [];
    mockFetch((url, init) => {
      if (url.includes('/auth/me')) return owner;
      if (url.includes('/members') && init?.method === 'POST') {
        posted.push(String(init.body));
        return reply;
      }
      if (url.includes('/members')) return { body: [] };
      return undefined;
    });
    return posted;
  };

  it("repeats the server's own reasons, one by one, when it refuses a weak password", async () => {
    withReply({ status: 400, body: { message: ['كلمة المرور لازم تحتوي رقم.', 'كلمة المرور لازم تحتوي حرف كبير.'] } });
    render(<TeamPage />);
    await submit('كلمااااتطويلة١');

    expect(await screen.findByText('كلمة المرور لازم تحتوي رقم. · كلمة المرور لازم تحتوي حرف كبير.')).toBeInTheDocument();
  });

  it('repeats a single sentence from the server as it is', async () => {
    withReply({ status: 400, body: { message: 'البريد مستخدم بالفعل.' } });
    render(<TeamPage />);
    await submit('كلمااااتطويلة١');

    expect(await screen.findByText('البريد مستخدم بالفعل.')).toBeInTheDocument();
  });

  it('falls back to what the form can check when the server refuses without a sentence', async () => {
    withReply({ status: 400, body: {} });
    render(<TeamPage />);
    await submit('كلمااااتطويلة١');

    expect(await screen.findByText(/البيانات ناقصة. اتأكد من البريد والاسم/)).toBeInTheDocument();
  });

  it('says the request failed, not that the data is wrong, when the failure is not about the data', async () => {
    withReply({ status: 500, body: {} });
    render(<TeamPage />);
    await submit('كلمااااتطويلة١');

    expect(await screen.findByText(/مقدرناش نضيف العضو. جرّب تاني/)).toBeInTheDocument();
  });

  it('sends a long enough password and says whose account it made', async () => {
    const posted = withReply({ body: { displayName: 'سارة', createdAccount: true } });
    render(<TeamPage />);
    await submit('كلمااااتطويلة١٢');

    expect(await screen.findByText(/تم إنشاء حساب لـ سارة/)).toBeInTheDocument();
    expect(JSON.parse(posted[0] ?? '{}')).toMatchObject({ temporaryPassword: 'كلمااااتطويلة١٢' });
  });
});
