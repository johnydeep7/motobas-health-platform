import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { adminPanelFetch } from '../helpers/admin-panel';
import { inVisiblePanel } from '../helpers/admin-tab';

/**
 * موبايل المستخدم: بيتفضّى لو فيه إيميل، ومبيتعرضش للتفريغ لو هو الطريق الوحيد للدخول.
 *
 * The email is the other way into the account, so it is never clearable. The phone can be emptied only when an email
 * exists: the API refuses the update otherwise with `ADMIN_USER_NEEDS_A_LOGIN`, and the screen that offers the box
 * follows the same rule so the refusal is never the first thing he hears about it.
 */

type Reply = { status?: number; body?: unknown };

const org = {
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  verificationStatus: 'VERIFIED',
  paymentDestination: 'CLINIC',
  paymentAccount: null,
  branches: [],
  _count: { memberships: 1 },
};

const userWithEmail = {
  id: 'u1',
  displayName: 'منى حسن',
  email: 'mona@example.com',
  phone: '01004419520',
  status: 'ACTIVE',
  memberships: [{ id: 'm1', role: 'OWNER', status: 'ACTIVE', organization: { id: 'o1', name: 'عيادة النور' } }],
  patientProfile: null,
  doctorProfile: null,
};

const userWithoutEmail = { ...userWithEmail, id: 'u2', displayName: 'سامي', email: null, phone: '01000000005' };

const panel = (rows: Parameters<typeof adminPanelFetch>[0], overrides?: (url: string, init?: RequestInit) => Reply | undefined) =>
  adminPanelFetch(rows, overrides);

const editField = (label: string, current: string) =>
  (inVisiblePanel().getAllByLabelText(label) as HTMLInputElement[]).filter((i) => i.value === current).at(-1) as HTMLInputElement;

async function openTab(name: string) {
  render(<ManagePage />);
  await screen.findByText('المنشآت (1)');
  fireEvent.click(screen.getByRole('link', { name }));
}

const bodySentTo = (calls: { url: string; init?: RequestInit }[], path: string) =>
  JSON.parse(String(calls.find((c) => c.url.endsWith(path))?.init?.body ?? '{}'));

describe('admin panel: emptying a user phone', () => {
  it('clears the phone when the account still has an email to sign in with', async () => {
    const api = panel({ organizations: [org], users: [userWithEmail] }, (url, init) =>
      init?.method === 'PATCH' && url.endsWith('/manage/users/u1') ? { body: {} } : undefined,
    );
    await openTab('المستخدمين');

    fireEvent.click((await inVisiblePanel().findAllByText('تعديل'))[0]);
    fireEvent.change(editField('الموبايل', '01004419520'), { target: { value: '' } });
    fireEvent.change(inVisiblePanel().getByLabelText('سبب التعديل'), { target: { value: 'الرقم اتغير' } });
    fireEvent.click(inVisiblePanel().getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/manage/users/u1'))).toBe(true));
    const body = bodySentTo(api.calls, '/manage/users/u1');
    expect(body.phone).toBeNull();
    expect(body.reason).toBe('الرقم اتغير');
    // The email is the login: it is never part of what an emptied box sends.
    expect(body.email).toBeUndefined();
  });

  it('offers no emptying for a phone that is the only way into the account', async () => {
    const api = panel({ organizations: [org], users: [userWithoutEmail] }, () => undefined);
    await openTab('المستخدمين');

    fireEvent.click((await inVisiblePanel().findAllByText('تعديل'))[0]);
    fireEvent.change(editField('الموبايل', '01000000005'), { target: { value: '' } });
    fireEvent.change(inVisiblePanel().getByLabelText('سبب التعديل'), { target: { value: 'الرقم اتغير' } });
    fireEvent.click(inVisiblePanel().getByRole('button', { name: 'حفظ' }));

    // An emptied box on a field that is not clearable is «no change»: nothing is sent, and the screen says so.
    expect(await screen.findByText('مفيش تغيير.')).toBeInTheDocument();
    expect(api.calls.some((c) => c.url.endsWith('/manage/users/u2'))).toBe(false);
  });
});
