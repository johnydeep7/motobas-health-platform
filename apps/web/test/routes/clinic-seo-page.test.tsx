import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ClinicSeoPage from '../../app/staff/seo/page';
import { resetNav } from '../helpers/nav';
import { mockFetch, urls } from '../helpers/fetch';

/**
 * «ظهورك على جوجل»: the screen a clinic's owner opens to get the words to paste on Google and Facebook, and the list of
 * places to put them.
 *
 * Two states matter and both are checked here: an owner with a branch sees his own place and the ready text built from
 * it, and a signed-in account that is not an owner or manager of a branch is told so plainly instead of being shown an
 * empty page. The signed-out door is checked too, because the screen holds nothing until the account is known.
 */
const membership = (role: string) => ({
  organizationId: 'org1',
  branchId: 'br1',
  role,
  organization: { name: 'عيادة النور' },
});

const notLinked = 'الحساب ده مش مربوط بفرع. اطلب من إدارة ميعاد تربطه بفرع العيادة عشان تقدر تشوف صفحتك والنص الجاهز.';

const profile = {
  organization: { id: 'org1', name: 'عيادة النور', description: 'عيادة أسنان في مطوبس.' },
  branch: { id: 'br1', name: 'فرع مطوبس', addressLine: 'شارع الجيش، مطوبس', phone: '01000000000' },
};

describe('the Google screen, signed out', () => {
  it('shows the door and none of the ready text', async () => {
    resetNav();
    mockFetch((url) => (url.includes('/auth/me') ? { status: 401, body: {} } : undefined));
    render(<ClinicSeoPage />);

    expect(await screen.findByText(/سجّل دخولك بحساب العيادة/)).toBeInTheDocument();
    // Nothing built from the clinic's data is on the screen before the account is known.
    expect(screen.queryByLabelText('نص جاهز')).toBeNull();
    expect(screen.queryByText('صفحتك على ميعاد')).toBeNull();
  });
});

describe('the Google screen, an owner with a branch', () => {
  it('shows his place, the ready text built from it, and where to paste it', async () => {
    resetNav();
    const { calls } = mockFetch((url) => {
      if (url.includes('/auth/me')) return { body: { csrfToken: 'csrf', user: { memberships: [membership('OWNER')] } } };
      // A clinic-wide owner is not a member of the branch, so the branch's own read is refused; the clinic read is
      // what describes the place.
      if (url.includes('/organizations/org1/branches/br1/profile')) return { status: 403, body: {} };
      return undefined;
    });
    render(<ClinicSeoPage />);

    // The three sections an owner came for.
    expect(await screen.findByRole('heading', { name: 'صفحتك على ميعاد' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'نص جاهز للنسخ' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'الأماكن اللي تسجّل فيها' })).toBeInTheDocument();

    // The ready text is his own name, his own address and phone, and his own booking link, in one paragraph.
    const ready = screen.getByLabelText('نص جاهز') as HTMLTextAreaElement;
    expect(ready.value).toContain('عيادة النور');
    expect(ready.value).toContain('فرع مطوبس');
    expect(ready.value).toContain('شارع الجيش، مطوبس');
    expect(ready.value).toContain('01000000000');
    expect(ready.value).toContain('الحجز أونلاين من غير حساب:');
    expect(ready.value).toContain('/clinic/br1');

    // The page it points at is the branch's own public page. The ready text above carries the same link inside the
    // textarea, so the address is allowed to appear more than once as long as it is there.
    expect(screen.getAllByText(/\/clinic\/br1/).length).toBeGreaterThan(0);
    // And the places list starts with the one that matters most.
    expect(screen.getByText('Google Business Profile')).toBeInTheDocument();

    // It read the branch it was given, not some other one.
    expect(urls(calls).some((u) => u.includes('/organizations/org1/branches/br1/profile'))).toBe(true);
  });
});

describe('the Google screen, an account that is not an owner or manager', () => {
  it('says the account is not linked to a branch instead of showing an empty page', async () => {
    resetNav();
    mockFetch((url) => {
      if (url.includes('/auth/me')) return { body: { csrfToken: 'csrf', user: { memberships: [membership('DOCTOR')] } } };
      return undefined;
    });
    render(<ClinicSeoPage />);

    expect(await screen.findByText(notLinked)).toBeInTheDocument();
    // No ready text and no place to paste it: there is no place behind this account yet.
    expect(screen.queryByLabelText('نص جاهز')).toBeNull();
    expect(screen.queryByText('صفحتك على ميعاد')).toBeNull();
  });
});

describe('the Google screen, an owner whose membership covers the whole clinic', () => {
  const wholeClinic = { ...membership('OWNER'), branchId: null };

  it('opens on the clinic first branch instead of saying the account is not linked', async () => {
    resetNav();
    const { calls } = mockFetch((url) => {
      if (url.includes('/auth/me')) return { body: { csrfToken: 'csrf', user: { memberships: [wholeClinic] } } };
      if (url.endsWith('/organizations/org1'))
        return {
          body: {
            branches: [
              { id: 'br1', name: 'فرع مطوبس', addressLine: 'شارع الجيش، مطوبس', phone: '01000000000' },
              { id: 'br2', name: 'فرع سيدي سالم' },
            ],
          },
        };
      // A clinic-wide owner is not a member of the branch, so the branch's own read is refused; the clinic read is
      // what describes the place.
      if (url.includes('/organizations/org1/branches/br1/profile')) return { status: 403, body: {} };
      if (url.includes('/organizations/org1/branches/br2/profile'))
        return {
          body: {
            organization: profile.organization,
            branch: { id: 'br2', name: 'فرع سيدي سالم', addressLine: 'شارع السوق، سيدي سالم', phone: '01001112223' },
          },
        };
      return undefined;
    });
    render(<ClinicSeoPage />);

    // His own place is on the screen, not a message about the account.
    expect(await screen.findByRole('heading', { name: 'صفحتك على ميعاد' })).toBeInTheDocument();
    expect(screen.queryByText(/مش مربوط بفرع/)).toBeNull();
    expect((screen.getByLabelText('نص جاهز') as HTMLTextAreaElement).value).toContain('فرع مطوبس');
    // The clinic read supplies the address and the phone when the branch's own read is refused.
    expect((screen.getByLabelText('نص جاهز') as HTMLTextAreaElement).value).toContain('عيادة النور');
    // Two branches, so he chooses, and the first one is already chosen.
    expect((screen.getByLabelText('الفرع') as HTMLSelectElement).value).toBe('br1');
    expect(screen.getByRole('option', { name: 'فرع سيدي سالم' })).toBeInTheDocument();
    expect(urls(calls).some((u) => u.endsWith('/organizations/org1'))).toBe(true);

    // Choosing the other branch reads that branch and the words follow it.
    fireEvent.change(screen.getByLabelText('الفرع'), { target: { value: 'br2' } });
    await waitFor(() => expect((screen.getByLabelText('نص جاهز') as HTMLTextAreaElement).value).toContain('فرع سيدي سالم'));
    expect((screen.getByLabelText('نص جاهز') as HTMLTextAreaElement).value).toContain('شارع السوق، سيدي سالم');
    expect((screen.getByLabelText('نص جاهز') as HTMLTextAreaElement).value).toContain('/clinic/br2');
  });

  it('still says the account is not linked when the clinic has no branch at all', async () => {
    resetNav();
    mockFetch((url) => {
      if (url.includes('/auth/me')) return { body: { csrfToken: 'csrf', user: { memberships: [wholeClinic] } } };
      if (url.endsWith('/organizations/org1')) return { body: { branches: [] } };
      return undefined;
    });
    render(<ClinicSeoPage />);

    expect(await screen.findByText(notLinked)).toBeInTheDocument();
    expect(screen.queryByLabelText('نص جاهز')).toBeNull();
  });
});
