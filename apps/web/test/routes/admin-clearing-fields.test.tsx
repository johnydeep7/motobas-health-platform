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

const listing = {
  id: 'l1',
  kind: 'CLINIC',
  nameAr: 'عيادة الرحمة',
  specialtyAr: 'أطفال',
  villageNameAr: 'مطوبس',
  addressText: 'شارع البحر',
  phone: '01000000000',
  notes: 'ملاحظة قديمة',
  verificationStatus: 'UNVERIFIED',
  organization: null,
  sources: [],
  hours: [],
};

const doctor = {
  id: 'd1',
  fullName: 'سارة أحمد',
  verification: 'VERIFIED',
  credentialRef: 'MED-123',
  professionalBio: 'نبذة عن الطبيبة',
  photoUrl: 'https://example.test/sara.png',
  specialties: [{ specialty: { id: 'sp1', nameAr: 'باطنة' } }],
  organizationLinks: [],
  _count: { services: 3 },
};

const specialty = {
  id: 'sp1',
  nameAr: 'باطنة',
  nameEn: 'Internal medicine',
  aliases: [],
  kind: 'SPECIALITY',
  sortOrder: 0,
  isActive: true,
  _count: { doctors: 3 },
};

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

describe('admin panel: emptying an optional field saves null', () => {
  it('clears the address, the phone and the notes of a place', async () => {
    const api = panel({ organizations: [org], listings: { items: [listing] } }, (url, init) =>
      init?.method === 'PATCH' && url.endsWith('/manage/directory-listings/l1') ? { body: {} } : undefined,
    );
    await openTab('الأماكن');
    await screen.findByText(/مش مربوط بمنشأة/);

    fireEvent.click((await inVisiblePanel().findAllByText('تعديل'))[0]);
    const address = editField('العنوان', 'شارع البحر');
    fireEvent.change(address, { target: { value: '' } });
    fireEvent.change(editField('التليفون', '01000000000'), { target: { value: '' } });
    fireEvent.change(editField('ملاحظات', 'ملاحظة قديمة'), { target: { value: '' } });
    fireEvent.change(inVisiblePanel().getByLabelText('سبب التعديل'), { target: { value: 'البيانات اتظبطت' } });
    saveBoxOf(address);

    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/manage/directory-listings/l1'))).toBe(true));
    const body = bodySentTo(api.calls, '/manage/directory-listings/l1');
    expect(body.addressText).toBeNull();
    expect(body.phone).toBeNull();
    expect(body.notes).toBeNull();
    // The name, the section and the village are columns the place cannot be without, so they were not sent at all.
    expect(body.nameAr).toBeUndefined();
    expect(body.specialtyAr).toBeUndefined();
    expect(body.villageNameAr).toBeUndefined();
  });

  it('clears the doctor bio and licence reference, and sends an emptied photo link as it is', async () => {
    const api = panel({ organizations: [org], doctors: [doctor] }, (url, init) =>
      init?.method === 'PATCH' && url.endsWith('/manage/doctors/d1') ? { body: {} } : undefined,
    );
    await openTab('الأطباء');

    fireEvent.click((await inVisiblePanel().findAllByText('تعديل'))[0]);
    const bio = editField('نبذة', 'نبذة عن الطبيبة');
    fireEvent.change(bio, { target: { value: '' } });
    fireEvent.change(editField('رقم الترخيص/المرجع', 'MED-123'), { target: { value: '' } });
    fireEvent.change(editField('رابط الصورة', 'https://example.test/sara.png'), { target: { value: '' } });
    saveBoxOf(bio);

    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/manage/doctors/d1'))).toBe(true));
    const body = bodySentTo(api.calls, '/manage/doctors/d1');
    expect(body.professionalBio).toBeNull();
    expect(body.credentialRef).toBeNull();
    // The API turns an empty link into «no photo» itself, so the panel sends the empty box and not a null.
    expect(body.photoUrl).toBe('');
    expect(body.fullName).toBeUndefined();
  });

  it('clears the English name of a section', async () => {
    const api = panel({ organizations: [org], specialties: [specialty] }, (url, init) =>
      init?.method === 'PATCH' && url.endsWith('/manage/specialties/sp1') ? { body: {} } : undefined,
    );
    await openTab('التخصصات');

    fireEvent.click((await inVisiblePanel().findAllByText('تعديل'))[0]);
    const nameEn = editField('الاسم بالإنجليزي', 'Internal medicine');
    fireEvent.change(nameEn, { target: { value: '' } });
    saveBoxOf(nameEn);

    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/manage/specialties/sp1'))).toBe(true));
    expect(bodySentTo(api.calls, '/manage/specialties/sp1').nameEn).toBeNull();
  });
});
