import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { adminPanelFetch } from '../helpers/admin-panel';
import { inVisiblePanel } from '../helpers/admin-tab';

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

/** The box whose label matches and whose value is the row's current one, so the row under test is the one edited. */
const editField = (label: string, current: string) =>
  (inVisiblePanel().getAllByLabelText(label) as HTMLInputElement[]).filter((i) => i.value === current).at(-1) as HTMLInputElement;

/** The save button that belongs to this field: the tab has other save buttons, so the click is scoped to its own box. */
const saveBoxOf = (input: HTMLInputElement) => {
  const box = input.closest('label')?.parentElement as HTMLElement;
  fireEvent.click(within(box).getByRole('button', { name: 'حفظ' }));
};

async function openTab(name: string) {
  render(<ManagePage />);
  await screen.findByText('المنشآت (1)');
  fireEvent.click(screen.getByRole('link', { name }));
}

/** The JSON body the panel sent to a path, so a test can say exactly what the API received. */
const bodySentTo = (calls: { url: string; init?: RequestInit }[], path: string) =>
  JSON.parse(String(calls.find((c) => c.url.endsWith(path))?.init?.body ?? '{}'));

describe('admin panel: emptying a user phone', () => {
  it('clears the phone when the account still has an email to sign in with', async () => {
    const api = panel({ organizations: [org], users: [userWithEmail] }, (url, init) =>
      init?.method === 'PATCH' && url.endsWith('/manage/users/u1') ? { body: {} } : undefined,
    );
    await openTab('المستخدمين');

    fireEvent.click((await inVisiblePanel().findAllByText('تعديل'))[0]);
    const phone = editField('الموبايل', '01004419520');
    fireEvent.change(phone, { target: { value: '' } });
    fireEvent.change(inVisiblePanel().getByLabelText('سبب التعديل'), { target: { value: 'الرقم اتغير' } });
    saveBoxOf(phone);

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
    const phone = editField('الموبايل', '01000000005');
    fireEvent.change(phone, { target: { value: '' } });
    fireEvent.change(inVisiblePanel().getByLabelText('سبب التعديل'), { target: { value: 'الرقم اتغير' } });
    saveBoxOf(phone);

    // An emptied box on a field that is not clearable is «no change»: nothing is sent, and the screen says so.
    expect(await screen.findByText('مفيش تغيير.')).toBeInTheDocument();
    expect(api.calls.some((c) => c.url.endsWith('/manage/users/u2'))).toBe(false);
  });
});
