import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DoctorProfileEditor } from '../../app/admin/manage/tabs/DoctorProfileEditor';
import type { Doctor, Specialty } from '../../app/admin/manage/types';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «صفحة الطبيب للمرضى»: the editor behind one doctor in the admin panel. The test reads what it shows, what it refuses
// to publish, and the exact body it sends, because a published page is what patients read.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));
// The browser does the shrinking; the test hands back a small image so the upload path is about the screen, not canvas.
const shrink = vi.hoisted(() => ({ value: { data: 'QUJD', mimeType: 'image/jpeg' } as { data: string; mimeType: string } | null }));
vi.mock('../../app/_lib/shrink-image', () => ({ shrinkImage: async () => shrink.value }));

const doctor = (over: Partial<Doctor> = {}): Doctor => ({
  id: 'd1',
  fullName: 'د. منى حسن',
  professionalBio: null,
  credentialRef: null,
  photoUrl: null,
  incomeBasis: 'PERCENT',
  incomeSharePercent: null,
  userId: null,
  user: null,
  verification: 'VERIFIED',
  specialties: [],
  organizationLinks: [],
  _count: { services: 0 },
  ...over,
});

const specialty = (over: Partial<Specialty> = {}): Specialty =>
  ({
    id: 'sp1',
    key: 'pediatrics',
    nameAr: 'أطفال',
    nameEn: 'Pediatrics',
    aliases: [],
    kind: 'SPECIALITY',
    sortOrder: 1,
    isActive: true,
    ...over,
  }) as Specialty;

const saved = (over: Record<string, unknown> = {}) => ({
  verification: 'VERIFIED',
  published: false,
  publicBio: 'طبيبة أطفال',
  yearsExperience: 8,
  specialtyIds: ['sp1'],
  credentials: [{ kind: 'CERTIFICATE', title: 'بكالوريوس طب', issuer: 'جامعة طنطا', year: 2014, isVisible: true }],
  sections: [{ heading: 'اللغات', body: 'عربي وإنجليزي', isVisible: true }],
  photoVersion: 3,
  ...over,
});

type Rows = { load?: { status?: number; body: unknown }; save?: { status?: number; body: unknown } };

function routes(rows: Rows = {}) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (path.startsWith('/manage/doctors/d1/public-profile')) {
      if (method === 'PATCH') return rows.save ?? { body: saved({ published: false }) };
      return rows.load ?? { body: saved() };
    }
    return undefined;
  });
}

const openEditor = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'إدارة صفحة الطبيب' }));
  await screen.findByRole('heading', { name: 'صفحة الطبيب للمرضى' });
};

const sentBody = (calls: Array<{ url: string; init?: RequestInit }>) =>
  JSON.parse(String(calls.find((c) => c.init?.method === 'PATCH')!.init!.body));

const renderEditor = (props: { doctor?: Doctor; specialties?: Specialty[]; onSaved?: () => void } = {}) =>
  render(
    <DoctorProfileEditor
      doctor={props.doctor ?? doctor()}
      specialties={props.specialties ?? [specialty()]}
      onSaved={props.onSaved ?? (() => {})}
    />,
  );

describe('«صفحة الطبيب للمرضى» - the page patients will read', () => {
  it('starts as one button, and says what the server refused instead of opening an empty form', async () => {
    routes({ load: { status: 403, body: { message: 'مش مسموح تعدّل الصفحة' } } });
    renderEditor();

    fireEvent.click(screen.getByRole('button', { name: 'إدارة صفحة الطبيب' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('مش مسموح تعدّل الصفحة');
    expect(screen.queryByRole('heading', { name: 'صفحة الطبيب للمرضى' })).toBeNull();
  });

  it('opens on what is already saved, with the credentials and the sections in their own fields', async () => {
    routes();
    renderEditor();
    await openEditor();

    expect(screen.getByDisplayValue('طبيبة أطفال')).toBeInTheDocument();
    expect(screen.getByDisplayValue('8')).toBeInTheDocument();
    expect(screen.getByDisplayValue('بكالوريوس طب')).toBeInTheDocument();
    expect(screen.getByDisplayValue('جامعة طنطا')).toBeInTheDocument();
    expect(screen.getByDisplayValue('اللغات')).toBeInTheDocument();
    expect(screen.getByText('التخصصات: أطفال')).toBeInTheDocument();
    expect(screen.getByAltText('معاينة صورة الطبيب')).toHaveAttribute('src', '/api/v1/platform-admin/manage/doctors/d1/portrait?v=3');
  });

  it('will not publish an unverified doctor, and says the page is not visible while the verification is stopped', async () => {
    // A doctor who was never verified cannot be published at all.
    routes({ load: { body: saved({ published: false }) } });
    const { unmount } = renderEditor({ doctor: doctor({ verification: 'PENDING' }) });
    await openEditor();
    expect(screen.getByRole('checkbox', { name: /نشر صفحة الطبيب للمرضى/ })).toBeDisabled();
    expect(screen.getByText('لازم توثّق الطبيب قبل ما تنشر صفحته.')).toBeInTheDocument();
    unmount();

    // One that was published and then lost the verification can be taken down, but not saved as published.
    forgetReads();
    routes({ load: { body: saved({ published: true }) } });
    renderEditor({ doctor: doctor({ verification: 'PENDING' }) });
    await openEditor();
    expect(screen.getByText('الصفحة مش ظاهرة حاليًا لأن التوثيق موقوف.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'حفظ صفحة الطبيب' })).toBeDisabled();
  });

  it('sends the page as the doctor wrote it: empty years as null, numeric years, and no editor keys in the body', async () => {
    const { calls } = routes();
    const onSaved = vi.fn();
    renderEditor({ onSaved });
    await openEditor();

    fireEvent.change(screen.getByDisplayValue('8'), { target: { value: '' } });
    fireEvent.change(screen.getByDisplayValue('اللغات'), { target: { value: 'اللغات المتاحة' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ صفحة الطبيب' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const body = sentBody(calls);
    expect(body.yearsExperience).toBeNull();
    expect(body.credentials).toEqual([{ kind: 'CERTIFICATE', title: 'بكالوريوس طب', issuer: 'جامعة طنطا', year: 2014, isVisible: true }]);
    expect(body.sections).toEqual([{ heading: 'اللغات المتاحة', body: 'عربي وإنجليزي', isVisible: true }]);
    expect(body.photo).toBeUndefined();
  });

  it('says whether the saved page is live or a hidden draft, and reads the panel list again', async () => {
    const live = routes({ save: { body: saved({ published: true }) } });
    const onSaved = vi.fn();
    renderEditor({ onSaved });
    await openEditor();

    fireEvent.click(screen.getByRole('checkbox', { name: /نشر صفحة الطبيب للمرضى/ }));
    fireEvent.click(screen.getByRole('button', { name: 'حفظ صفحة الطبيب' }));
    expect(await screen.findByText('اتحفظت الصفحة وهي ظاهرة للمرضى.')).toBeInTheDocument();
    expect(onSaved).toHaveBeenCalled();
    expect(sentBody(live.calls).published).toBe(true);
  });

  it('tells the owner to review the fields when the API rejects them one by one', async () => {
    routes({ save: { status: 400, body: { message: ['title must not be empty'] } } });
    renderEditor();
    await openEditor();

    fireEvent.click(screen.getByRole('button', { name: 'حفظ صفحة الطبيب' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'راجع الحقول، وخصوصًا الاسم والجهة والسنة في الشهادات، والعنوان والمحتوى في الأقسام.',
    );
  });

  it('adds a credential, moves it, and sends the order he put it in', async () => {
    const { calls } = routes();
    renderEditor();
    await openEditor();

    fireEvent.click(screen.getByRole('button', { name: 'إضافة شهادة أو ترخيص' }));
    const added = screen.getByRole('group', { name: 'الشهادة أو الترخيص 2' });
    fireEvent.change(within(added).getByRole('textbox', { name: 'اسم الشهادة أو الترخيص' }), { target: { value: 'ماجستير أطفال' } });
    fireEvent.change(within(added).getByRole('textbox', { name: 'الجهة المصدرة' }), { target: { value: 'جامعة القاهرة' } });
    fireEvent.change(within(added).getByRole('spinbutton', { name: 'سنة الإصدار' }), { target: { value: '2018' } });
    fireEvent.click(screen.getByRole('button', { name: 'حرّك الشهادة أو الترخيص 2 لفوق' }));
    fireEvent.click(screen.getByRole('button', { name: 'حفظ صفحة الطبيب' }));

    await waitFor(() => expect(calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    const credentials = sentBody(calls).credentials as { title: string }[];
    expect(credentials[0].title).toBe('ماجستير أطفال');
    expect(credentials[1].title).toBe('بكالوريوس طب');
  });

  it('removes a section, and stops him adding more than twelve', async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ heading: `قسم ${i + 1}`, body: 'نص', isVisible: true }));
    routes({ load: { body: saved({ sections: many }) } });
    renderEditor();
    await openEditor();

    expect(screen.getByRole('button', { name: 'إضافة قسم' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'حذف القسم 12' }));
    expect(screen.getByRole('button', { name: 'إضافة قسم' })).toBeEnabled();
  });

  it('picks specialities by search, and shows what is chosen on the closed picker', async () => {
    const list = Array.from({ length: 3 }, (_, i) => specialty({ id: `sp${i + 1}`, nameAr: `تخصص ${i + 1}` }));
    routes({ load: { body: saved({ specialtyIds: [] }) } });
    renderEditor({ specialties: list });
    await openEditor();

    expect(screen.getByText('التخصصات: لم يُحدد')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('ابحث عن تخصص'), { target: { value: 'تخصص 2' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'تخصص 2' }));
    expect(screen.getByText('التخصصات: تخصص 2')).toBeInTheDocument();
  });

  it('removes the portrait only when it is saved, and says so first', async () => {
    const { calls } = routes();
    renderEditor();
    await openEditor();

    fireEvent.click(screen.getByRole('button', { name: 'إزالة الصورة عند الحفظ' }));
    expect(screen.getByText('هتتشال الصورة عند الحفظ.')).toBeInTheDocument();
    expect(screen.queryByAltText('معاينة صورة الطبيب')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'حفظ صفحة الطبيب' }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    expect(sentBody(calls).photo).toBeNull();
  });

  it('takes a picture the owner picked, previews it, and sends it with the page', async () => {
    const { calls } = routes();
    renderEditor();
    await openEditor();

    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'.repeat(1000)], 'portrait.jpg', { type: 'image/jpeg' })] } });

    const preview = await screen.findByAltText('معاينة صورة الطبيب');
    expect(preview).toHaveAttribute('src', 'data:image/jpeg;base64,QUJD');
    fireEvent.click(screen.getByRole('button', { name: 'حفظ صفحة الطبيب' }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    expect(sentBody(calls).photo).toEqual({ data: 'QUJD', mimeType: 'image/jpeg' });
  });

  it('refuses a picture too large to send, and one it cannot prepare, before anything is saved', async () => {
    routes();
    renderEditor();
    await openEditor();
    const input = document.querySelector('input[type=file]') as HTMLInputElement;

    const huge = new File(['x'], 'huge.jpg', { type: 'image/jpeg' });
    Object.defineProperty(huge, 'size', { value: 13 * 1024 * 1024 });
    fireEvent.change(input, { target: { files: [huge] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('اختار صورة أقل من ١٢ ميجابايت.');

    shrink.value = null;
    fireEvent.change(input, { target: { files: [new File(['x'], 'small.jpg', { type: 'image/jpeg' })] } });
    expect(await screen.findByRole('alert')).toHaveTextContent('ما قدرناش نجهّز الصورة. جرّب صورة JPEG أو PNG أصغر.');
    shrink.value = { data: 'QUJD', mimeType: 'image/jpeg' };
  });

  it('says the page could not be read when the request itself fails, instead of opening an empty editor', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new Error('offline'))),
    );
    renderEditor();
    fireEvent.click(screen.getByRole('button', { name: 'إدارة صفحة الطبيب' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر تحميل صفحة الطبيب. جرّب مرة تانية.');
  });

  it('closes back to the one button without saving anything', async () => {
    const { calls } = routes();
    renderEditor();
    await openEditor();

    fireEvent.click(screen.getByRole('button', { name: 'إغلاق المحرر' }));
    expect(screen.getByRole('button', { name: 'إدارة صفحة الطبيب' })).toBeInTheDocument();
    expect(calls.some((c) => c.init?.method === 'PATCH')).toBe(false);
  });
});
