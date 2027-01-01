import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { adminPanelFetch } from '../helpers/admin-panel';
import { inVisiblePanel } from '../helpers/admin-tab';

/**
 * تفريغ حقل اختياري: الخانة الفاضية قرار، والـAPI لازم يستقبل `null`.
 *
 * The shared edit box treats an emptied box as «no change» unless the tab names the key as clearable, and the tab then
 * has to send `null` instead of an empty string: the API validates text with a minimum length, so `''` is refused, and a
 * column that keeps `''` draws an empty line where the screen should show nothing at all. Each test below walks the
 * real path — open the row, empty the box, save — and reads the body the panel actually sent.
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
    fireEvent.change(editField('العنوان', 'شارع البحر'), { target: { value: '' } });
    fireEvent.change(editField('التليفون', '01000000000'), { target: { value: '' } });
    fireEvent.change(editField('ملاحظات', 'ملاحظة قديمة'), { target: { value: '' } });
    fireEvent.change(inVisiblePanel().getByLabelText('سبب التعديل'), { target: { value: 'البيانات اتظبطت' } });
    fireEvent.click(inVisiblePanel().getByRole('button', { name: 'حفظ' }));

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
    fireEvent.change(editField('نبذة', 'نبذة عن الطبيبة'), { target: { value: '' } });
    fireEvent.change(editField('رقم الترخيص/المرجع', 'MED-123'), { target: { value: '' } });
    fireEvent.change(editField('رابط الصورة', 'https://example.test/sara.png'), { target: { value: '' } });
    fireEvent.click(inVisiblePanel().getByRole('button', { name: 'حفظ' }));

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
    fireEvent.change(editField('الاسم بالإنجليزي', 'Internal medicine'), { target: { value: '' } });
    fireEvent.click(inVisiblePanel().getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/manage/specialties/sp1'))).toBe(true));
    expect(bodySentTo(api.calls, '/manage/specialties/sp1').nameEn).toBeNull();
  });
});
