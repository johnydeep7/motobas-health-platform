import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TeamPage from '../../app/staff/team/page';
import { mockFetch } from '../helpers/fetch';

/**
 * «إيقاف الوصول» on the team screen.
 *
 * The button used to ask with `window.confirm`, and an automated browser dismisses that box without telling anyone:
 * the handler returned on its first line, so no request went out, no message appeared and the member stayed active —
 * which is exactly what a person debugging it reported three times in a row. These tests answer the question the way
 * the page now asks it, in its own dialog, and check the thing that actually matters: the PATCH that changes the
 * membership, and the sentence the desk reads afterwards.
 */
const owner = {
  body: {
    csrfToken: 'c',
    user: { memberships: [{ organizationId: 'o1', branchId: null, role: 'OWNER', organization: { name: 'عيادة د.مني' } }] },
  },
};

const receptionist = {
  id: 'm1',
  displayName: 'استقبال تجربة',
  role: 'RECEPTION',
  status: 'ACTIVE',
  email: 'reception.test@clinic.test',
  branchName: 'الفرع الرئيسي',
};

/** The clinic's team, as the API really behaves: the membership changes, so the next read says so. */
function teamApi(status = 200) {
  let suspended = false;
  return mockFetch((url, init) => {
    if (url.includes('/auth/me')) return owner;
    if (url.includes('/members/') && init?.method === 'PATCH') {
      if (status < 300) suspended = true;
      return { status, body: {} };
    }
    if (url.endsWith('/members')) return { body: [{ ...receptionist, status: suspended ? 'REVOKED' : 'ACTIVE' }] };
    return undefined;
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('suspending a member of the team', () => {
  it('asks in the page, then sends the change and says it happened', async () => {
    const api = teamApi();
    render(<TeamPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'إيقاف الوصول' }));

    // The question is the page's own, so a person can read it and a test can answer it.
    expect(await screen.findByText(/إيقاف وصول استقبال تجربة؟/)).toBeInTheDocument();
    // Nothing has been sent yet: asking is not doing.
    expect(api.calls.some((c) => c.init?.method === 'PATCH')).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'أوقف الوصول' }));

    await waitFor(() => expect(api.calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    const sent = api.calls.find((c) => c.init?.method === 'PATCH');
    expect(sent?.url).toContain('/organizations/o1/members/m1');
    expect(JSON.parse(String(sent?.init?.body))).toMatchObject({ status: 'REVOKED' });
    expect(await screen.findByText('تم إيقاف وصول استقبال تجربة.')).toBeInTheDocument();
    // And the row itself moves, with no reload: a screen that only tells the truth after F5 teaches the desk to press
    // the button again, which is how a working button came to look broken.
    expect(await screen.findByRole('heading', { name: /موقوفين/ })).toBeInTheDocument();
    expect(screen.getByText('موقوف')).toBeInTheDocument();
  });

  it('says it did not work instead of going quiet when the API refuses', async () => {
    const api = teamApi(403);
    render(<TeamPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'إيقاف الوصول' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أوقف الوصول' }));

    await waitFor(() => expect(api.calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    expect(await screen.findByText('مقدرناش نغيّر الوصول. جرّب تاني أو كلّم إدارة ميعاد.')).toBeInTheDocument();
    expect(screen.queryByText('تم إيقاف وصول استقبال تجربة.')).toBeNull();
  });

  it('never reaches for the browser’s own confirm box, which no automated check can answer', async () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    teamApi();
    render(<TeamPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'إيقاف الوصول' }));
    expect(confirm).not.toHaveBeenCalled();
  });
});
