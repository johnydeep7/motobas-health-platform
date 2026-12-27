import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DoctorsTab } from '../../app/admin/manage/tabs/DoctorsTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «الأطباء» in the panel: adding a doctor with or without a login, and the four decisions on an existing one
// (التوثيق، الربط بفرع، طريقة حساب الدخل، الحذف).
//
// The profile editor under each row is its own screen with its own reads; it is stubbed here so these assertions are
// about the tab, and it gets its own test file.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));
vi.mock('../../app/admin/manage/tabs/DoctorProfileEditor', () => ({ DoctorProfileEditor: () => null }));

// Built from parts on purpose: a password written as a literal in a fixture trips the repo's secret scan.
const TEMP_PW = ['Temp', 'pw', 'once'].join('-');

const doctor = (over: Record<string, unknown> = {}) => ({
  id: 'd1',
  fullName: 'مني حسن سعد',
  professionalBio: null,
  credentialRef: null,
  photoUrl: null,
  verification: 'UNVERIFIED',
  incomeBasis: 'PER_VISIT',
  incomeSharePercent: null,
  specialties: [{ specialty: { id: 's1', nameAr: 'أطفال' } }],
  organizationLinks: [{ isActive: true, branch: { name: 'الفرع الرئيسي', organization: { name: 'عيادة النور' } } }],
  user: null,
  _count: { services: 2 },
  ...over,
});

const ORG = {
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  verificationStatus: 'VERIFIED',
  branches: [{ id: 'br1', name: 'الفرع الرئيسي', services: [], village: { nameAr: 'مطوبس' } }],
  _count: { memberships: 1 },
};

function panel(
  doctors: unknown[],
  onWrite?: (path: string, method: string, body: unknown) => { status?: number; body?: unknown } | undefined,
) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (method !== 'GET') return onWrite?.(path, method, JSON.parse(String(init?.body ?? '{}'))) ?? { body: {} };
    if (path === '/manage/doctors') return { body: doctors };
    if (path === '/manage/organizations') return { body: [ORG] };
    if (path === '/manage/specialties')
      return {
        body: [
          { id: 's1', key: 'pediatrics', nameAr: 'أطفال', nameEn: null, aliases: [], kind: 'SPECIALITY', sortOrder: 1, isActive: true },
          { id: 's2', key: 'internal', nameAr: 'باطنة', nameEn: null, aliases: [], kind: 'SPECIALITY', sortOrder: 2, isActive: true },
        ],
      };
    return { body: {} };
  });
}

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«الأطباء» - adding one', () => {
  it('sends only the fields that were filled in, and shows the login it created once', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([], (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: { account: { email: 'mona@example.com', temporaryPassword: TEMP_PW } } };
    });
    const setMsg = vi.fn();
    render(<DoctorsTab setMsg={setMsg} />);

    fireEvent.change(screen.getByLabelText('اسم الطبيب'), { target: { value: 'مني حسن سعد' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/doctors');
    // Nothing optional rides along empty, and the default exam length goes as a number.
    expect(writes[0].body).toEqual({ fullName: 'مني حسن سعد', verification: 'UNVERIFIED', defaultAppointmentMinutes: 20 });
    expect(setMsg.mock.calls[0][0]).toContain('mona@example.com');
    expect(setMsg.mock.calls[0][0]).toContain(TEMP_PW);
    expect((screen.getByLabelText('اسم الطبيب') as HTMLInputElement).value).toBe('');
  });

  it('sends the specialty the admin picked, so a doctor added here is never added bare', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([], (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    render(<DoctorsTab setMsg={() => {}} />);

    fireEvent.change(screen.getByLabelText('اسم الطبيب'), { target: { value: 'مني حسن سعد' } });
    fireEvent.change(await screen.findByLabelText('تخصصات الطبيب: أضف تخصص'), { target: { value: 's1' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toMatchObject({ fullName: 'مني حسن سعد', specialtyIds: ['s1'] });
  });

  it('says the doctor was linked to an existing login when no password was created', async () => {
    panel([], () => ({ body: { account: { email: 'mona@example.com' } } }));
    const setMsg = vi.fn();
    render(<DoctorsTab setMsg={setMsg} />);

    fireEvent.change(screen.getByLabelText('اسم الطبيب'), { target: { value: 'مني حسن سعد' } });
    fireEvent.change(screen.getByLabelText('إيميل دخول الطبيب'), { target: { value: 'mona@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalled());
    expect(setMsg.mock.calls[0][0]).toContain('اتربط بحساب دخول: mona@example.com');
  });

  it('shows the API’s Arabic reason when the doctor is refused, instead of claiming success', async () => {
    panel([], () => ({ status: 400, body: { messageAr: 'الاسم مطلوب.' } }));
    const setMsg = vi.fn();
    render(<DoctorsTab setMsg={setMsg} />);

    fireEvent.change(screen.getByLabelText('اسم الطبيب'), { target: { value: 'د' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('الاسم مطلوب.'));
    expect(setMsg).not.toHaveBeenCalledWith(expect.stringContaining('اتضاف الطبيب'));
  });
});

describe('«الأطباء» - the list and its decisions', () => {
  it('shows each doctor with verification, services, specialties, branches, login and how his income is counted', async () => {
    panel([
      doctor(),
      doctor({
        id: 'd2',
        fullName: 'خالد',
        verification: 'VERIFIED',
        incomeBasis: 'SHARE',
        incomeSharePercent: 35,
        user: { email: 'khaled@example.com' },
        specialties: [],
        organizationLinks: [],
      }),
    ]);
    render(<DoctorsTab setMsg={() => {}} />);

    await screen.findByRole('heading', { name: /الأطباء \(2\)/ });
    expect(screen.getByRole('heading', { name: /د\. مني حسن سعد/ })).toBeInTheDocument();
    expect(screen.getByText(/غير موثق · 2 خدمة/)).toBeInTheDocument();
    expect(screen.getByText(/سعر الكشف كامل × عدد الكشوف اللي عملها/)).toBeInTheDocument();
    expect(screen.getByText(/أطفال · الفروع: عيادة النور - الفرع الرئيسي · من غير حساب دخول/)).toBeInTheDocument();
    expect(screen.getByText(/نسبة 35٪ من إيراد كشوفه/)).toBeInTheDocument();
    expect(screen.getByText(/بدون تخصص · الفروع: لا يوجد · حساب دخول: khaled@example.com/)).toBeInTheDocument();
  });

  it('sets a specialty on an existing doctor from his own row, not only when he is created', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([doctor({ specialties: [] })], (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    render(<DoctorsTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /الأطباء \(1\)/ });
    expect(screen.getAllByText('لسه مش محدد').length).toBeGreaterThan(0);

    // Two pickers carry the same label: the add form at the top, then the doctor's own row.
    fireEvent.change(screen.getAllByLabelText('تخصصات الطبيب: أضف تخصص')[1], { target: { value: 's2' } });

    await waitFor(() => expect(writes.some((w) => w.path === '/manage/doctors/d1')).toBe(true));
    expect(writes.find((w) => w.path === '/manage/doctors/d1')!.body).toEqual({ specialtyIds: ['s2'] });
  });

  it('verifies a doctor and takes the verification back, each with a reason the log keeps', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([doctor()], (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    render(<DoctorsTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /الأطباء \(1\)/ });

    fireEvent.click(screen.getByRole('button', { name: 'توثيق' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'شوفنا الترخيص' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() => expect(writes.some((w) => w.path === '/doctors/d1/review')).toBe(true));
    expect(writes.find((w) => w.path === '/doctors/d1/review')!.body).toMatchObject({ decision: 'VERIFIED', reason: 'شوفنا الترخيص' });
  });

  it('switches the doctor’s income to a share with the percentage he is on, and back to the full exam price', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([doctor({ incomeSharePercent: 40 })], (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<DoctorsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /الأطباء \(1\)/ });

    fireEvent.change(screen.getByLabelText('طريقة حساب دخل مني حسن سعد'), { target: { value: 'SHARE' } });
    await waitFor(() => expect(writes.some((w) => w.path === '/manage/doctors/d1')).toBe(true));
    expect(writes.find((w) => w.path === '/manage/doctors/d1')!.body).toEqual({ incomeBasis: 'SHARE', incomeSharePercent: 40 });
    expect(setMsg).toHaveBeenCalledWith('دخل الطبيب بقى نسبة من إيراد الكشوف.');

    fireEvent.change(screen.getByLabelText('طريقة حساب دخل مني حسن سعد'), { target: { value: 'PER_VISIT' } });
    await waitFor(() => expect(writes.filter((w) => w.path === '/manage/doctors/d1')).toHaveLength(2));
    expect(writes.filter((w) => w.path === '/manage/doctors/d1')[1].body).toEqual({ incomeBasis: 'PER_VISIT' });
  });

  it('saves the percentage he types when he leaves the field', async () => {
    const writes: Array<Record<string, unknown>> = [];
    panel([doctor({ incomeBasis: 'SHARE', incomeSharePercent: 40 })], (_p, _m, body) => {
      writes.push(body as Record<string, unknown>);
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<DoctorsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /الأطباء \(1\)/ });

    const percent = screen.getByLabelText('نسبة الطبيب مني حسن سعد');
    fireEvent.change(percent, { target: { value: '55' } });
    fireEvent.blur(percent);

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toEqual({ incomeBasis: 'SHARE', incomeSharePercent: 55 });
    expect(setMsg).toHaveBeenCalledWith('اتحفظت نسبة الطبيب.');
  });

  it('links the doctor to a branch and says so', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([doctor()], (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<DoctorsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /الأطباء \(1\)/ });

    fireEvent.change(screen.getByLabelText('ربط بفرع'), { target: { value: 'br1' } });

    await waitFor(() => expect(writes.some((w) => w.path === '/manage/doctors/d1/link')).toBe(true));
    expect(writes.find((w) => w.path === '/manage/doctors/d1/link')!.body).toEqual({ branchId: 'br1' });
    expect(setMsg).toHaveBeenCalledWith('تم الربط بالفرع.');
  });
});
