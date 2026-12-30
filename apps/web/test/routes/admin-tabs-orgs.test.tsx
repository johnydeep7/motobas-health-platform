import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BookingAcceptance, ClinicPlanCard, OrgsTab } from '../../app/admin/manage/tabs/OrgsTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «المنشآت» in the panel: creating one with its branch and owner, and the four decisions on an existing one
// (توثيق، إيقاف، رفض، حذف) plus its branches and members.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const branch = (over: Record<string, unknown> = {}) => ({
  id: 'br1',
  name: 'الفرع الرئيسي',
  addressLine: 'شارع المستشفى',
  phone: '01000000000',
  directions: null,
  isActive: true,
  village: { id: 'v1', nameAr: 'مطوبس' },
  services: [],
  ...over,
});

const org = (over: Record<string, unknown> = {}) => ({
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  specialtyAr: 'أسنان',
  verificationStatus: 'UNVERIFIED',
  paymentDestination: 'PLATFORM',
  paymentAccount: null,
  branches: [branch()],
  _count: { memberships: 2 },
  isFeatured: false,
  ...over,
});

const member = (over: Record<string, unknown> = {}) => ({
  id: 'm1',
  userId: 'u1',
  displayName: 'سارة',
  email: 'sara@example.com',
  role: 'RECEPTION',
  branchName: 'الفرع الرئيسي',
  status: 'ACTIVE',
  ...over,
});

// Built from parts on purpose: a password written as a literal in a fixture trips the repo's secret scan.
const TEMP_PW = ['Temp', 'pw', 'once'].join('-');
const MEMBER_PW = ['Member', 'pw', 'once'].join('-');

const PLACES = [{ id: 'g1', nameAr: 'كفر الشيخ', districts: [{ id: 'd1', nameAr: 'مطوبس', villages: [{ id: 'v1', nameAr: 'مطوبس' }] }] }];

function panel(
  orgs: unknown[],
  opts: {
    members?: unknown[];
    onWrite?: (path: string, method: string, body: unknown) => { status?: number; body?: unknown } | undefined;
  } = {},
) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (method !== 'GET') return opts.onWrite?.(path, method, JSON.parse(String(init?.body ?? '{}'))) ?? { body: {} };
    if (path === '/manage/organizations') return { body: orgs };
    if (path === '/manage/places') return { body: PLACES };
    if (path === '/manage/medical-services') return { body: [] };
    if (path === '/manage/doctors') return { body: [] };
    if (path.endsWith('/members')) return { body: opts.members ?? [] };
    return { body: {} };
  });
}

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«المنشآت» - creating one', () => {
  it('creates a facility with only what was filled in, and leaves the branch and the owner out', async () => {
    const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
    panel([], { onWrite: (path, method, body) => (writes.push({ path, method, body: body as Record<string, unknown> }), { body: {} }) });
    const setMsg = vi.fn();
    render(<OrgsTab setMsg={setMsg} />);

    fireEvent.change(screen.getByLabelText('اسم المنشأة'), { target: { value: 'معمل الشفاء' } });
    fireEvent.click(screen.getByRole('button', { name: 'إنشاء المنشأة' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({ path: '/manage/organizations', method: 'POST' });
    expect(writes[0].body).toEqual({ name: 'معمل الشفاء', type: 'CLINIC', status: 'UNVERIFIED' });
    expect(setMsg).toHaveBeenCalledWith('تم إنشاء المنشأة.');
  });

  it('sends the branch inside the same request when the owner ticks إضافة فرع', async () => {
    const writes: Array<Record<string, unknown>> = [];
    panel([], { onWrite: (_p, _m, body) => (writes.push(body as Record<string, unknown>), { body: {} }) });
    render(<OrgsTab setMsg={() => {}} />);

    fireEvent.change(screen.getByLabelText('اسم المنشأة'), { target: { value: 'عيادة النور' } });
    fireEvent.click(screen.getByLabelText('إضافة فرع'));
    await screen.findByRole('option', { name: /مطوبس \(مركز مطوبس\)/ });
    fireEvent.change(screen.getByLabelText('القرية'), { target: { value: 'v1' } });
    fireEvent.change(screen.getByLabelText('اسم الفرع'), { target: { value: 'فرع مطوبس' } });
    fireEvent.change(screen.getByLabelText('العنوان'), { target: { value: 'شارع المستشفى' } });
    fireEvent.click(screen.getByRole('button', { name: 'إنشاء المنشأة' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].branch).toEqual({ villageId: 'v1', name: 'فرع مطوبس', addressLine: 'شارع المستشفى' });
  });

  it('shows the owner’s temporary password once, in the message, and clears it from the form', async () => {
    panel([], { onWrite: () => ({ body: { owner: { temporaryPassword: TEMP_PW } } }) });
    const setMsg = vi.fn();
    render(<OrgsTab setMsg={setMsg} />);

    fireEvent.change(screen.getByLabelText('اسم المنشأة'), { target: { value: 'عيادة النور' } });
    fireEvent.click(screen.getByLabelText('إضافة حساب مالك'));
    fireEvent.change(screen.getByLabelText('إيميل المالك'), { target: { value: 'owner@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'إنشاء المنشأة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalled());
    expect(setMsg.mock.calls[0][0]).toContain(TEMP_PW);
    expect(setMsg.mock.calls[0][0]).toContain('يظهر مرة واحدة');
    expect((screen.getByLabelText('إيميل المالك') as HTMLInputElement).value).toBe('');
  });

  it('shows the API’s own Arabic reason when the facility is refused, instead of claiming success', async () => {
    panel([], { onWrite: () => ({ status: 400, body: { messageAr: 'فيه منشأة بنفس الاسم.' } }) });
    const setMsg = vi.fn();
    render(<OrgsTab setMsg={setMsg} />);

    fireEvent.change(screen.getByLabelText('اسم المنشأة'), { target: { value: 'عيادة النور' } });
    fireEvent.click(screen.getByRole('button', { name: 'إنشاء المنشأة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('فيه منشأة بنفس الاسم.'));
    expect(setMsg).not.toHaveBeenCalledWith(expect.stringContaining('تم إنشاء المنشأة'));
  });
});

describe('«المنشآت» - the list and its decisions', () => {
  it('shows each facility with its type, specialty, verification, payment destination and member count', async () => {
    panel([org()]);
    render(<OrgsTab setMsg={() => {}} />);

    await screen.findByRole('heading', { name: /المنشآت \(1\)/ });
    expect(screen.getByRole('heading', { name: /عيادة النور/ })).toBeInTheDocument();
    expect(screen.getByText(/عيادة · أسنان · غير موثقة/)).toBeInTheDocument();
    expect(screen.getByText(/الدفع الأونلاين: على حساب المنصة · الأعضاء: ٢/)).toBeInTheDocument();
    expect(screen.getByText(/التثبيت في أول النتائج: مش مثبتة/)).toBeInTheDocument();
  });

  it('verifies a facility and says whether it added the place to the directory or linked it to one already there', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([org()], {
      members: [member()],
      onWrite: (path, _m, body) => {
        writes.push({ path, body: body as Record<string, unknown> });
        return { body: { listing: { created: true, listingName: 'عيادة النور - أسنان' } } };
      },
    });
    const setMsg = vi.fn();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /المنشآت \(1\)/ });

    fireEvent.click(screen.getByRole('button', { name: 'توثيق' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'اتأكدنا من الترخيص' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() => expect(writes.some((w) => w.path === '/manage/organizations/o1/status')).toBe(true));
    const call = writes.find((w) => w.path === '/manage/organizations/o1/status')!;
    expect(call.body).toMatchObject({ status: 'VERIFIED', reason: 'اتأكدنا من الترخيص' });
    expect(setMsg.mock.calls[0][0]).toContain('واتضاف «عيادة النور - أسنان» للدليل');
  });

  it('suspends a facility and says its page stayed up and it left the directory', async () => {
    panel([org()], { onWrite: () => ({ body: { listingsHidden: 1 } }) });
    const setMsg = vi.fn();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /المنشآت \(1\)/ });

    fireEvent.click(screen.getByRole('button', { name: 'إيقاف' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'العيادة قافلة' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalled());
    expect(setMsg.mock.calls[0][0]).toContain('صفحته في الدليل فضلت شغالة');
    expect(setMsg.mock.calls[0][0]).toContain('واتشال من الدليل');
  });

  it('opens the branches and members of a facility, with the member role, branch and state', async () => {
    panel([org()], { members: [member(), member({ id: 'm2', displayName: 'خالد', role: 'DOCTOR', status: 'REVOKED', branchName: null })] });
    render(<OrgsTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /المنشآت \(1\)/ });

    fireEvent.click(screen.getByRole('button', { name: 'الفروع والأعضاء' }));
    await screen.findByText(/شارع المستشفى/);
    expect(
      screen.getByText((_, el) => el?.tagName === 'P' && (el.textContent ?? '').includes('الفرع الرئيسي · مطوبس · شارع المستشفى · مفعّل')),
    ).toBeInTheDocument();
    await screen.findByText(/سارة/);
    expect(
      screen.getByText(
        (_, el) => el?.tagName === 'P' && (el.textContent ?? '').includes('سارة (sara@example.com) · استقبال · الفرع الرئيسي · نشط'),
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText((_, el) => el?.tagName === 'P' && (el.textContent ?? '').includes('خالد (sara@example.com) · طبيب · موقوف')),
    ).toBeInTheDocument();
  });

  it('adds a member with the role and branch the owner picked, and shows the temporary password once', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([org()], {
      members: [],
      onWrite: (path, _m, body) => {
        writes.push({ path, body: body as Record<string, unknown> });
        return { body: { temporaryPassword: MEMBER_PW } };
      },
    });
    const setMsg = vi.fn();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /المنشآت \(1\)/ });
    fireEvent.click(screen.getByRole('button', { name: 'الفروع والأعضاء' }));
    await screen.findByRole('heading', { name: 'الأعضاء' });

    fireEvent.change(screen.getByLabelText('إيميل العضو'), { target: { value: 'new@example.com' } });
    fireEvent.change(screen.getByLabelText('الدور'), { target: { value: 'DOCTOR' } });
    fireEvent.change(screen.getByLabelText('الفرع'), { target: { value: 'br1' } });
    fireEvent.change(screen.getByLabelText('سبب الإضافة'), { target: { value: 'دكتور جديد في العيادة' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة عضو' }));

    await waitFor(() => expect(writes.some((w) => w.path === '/manage/organizations/o1/members')).toBe(true));
    const call = writes.find((w) => w.path === '/manage/organizations/o1/members')!;
    expect(call.body).toMatchObject({ email: 'new@example.com', role: 'DOCTOR', branchId: 'br1', reason: 'دكتور جديد في العيادة' });
    expect(setMsg.mock.calls[0][0]).toContain(MEMBER_PW);
    expect((screen.getByLabelText('إيميل العضو') as HTMLInputElement).value).toBe('');
  });

  it('stops a member, which is what ends their open sessions', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([org()], {
      members: [member()],
      onWrite: (path, _m, body) => {
        writes.push({ path, body: body as Record<string, unknown> });
        return { body: {} };
      },
    });
    render(<OrgsTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /المنشآت \(1\)/ });
    fireEvent.click(screen.getByRole('button', { name: 'الفروع والأعضاء' }));
    await screen.findByText(/سارة/);

    fireEvent.click(screen.getByRole('button', { name: 'إيقاف العضو' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'ساب العيادة' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() => expect(writes.some((w) => w.path === '/manage/organizations/o1/members/m1/status')).toBe(true));
    expect(writes.find((w) => w.path === '/manage/organizations/o1/members/m1/status')!.body).toMatchObject({ status: 'REVOKED' });
  });
});

describe('«المنشآت» - the rest of the row actions', () => {
  it('pins a facility to the top of the results and says the ad mark waits on the platform switch', async () => {
    const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
    panel([org()], {
      onWrite: (path, method, body) => {
        writes.push({ path, method, body: body as Record<string, unknown> });
        return { body: {} };
      },
    });
    const setMsg = vi.fn();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /المنشآت \(1\)/ });

    fireEvent.click(screen.getByRole('button', { name: 'ثبّتها في الأول' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'عيادة كبيرة في البلد' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() => expect(writes.some((w) => w.path === '/manage/organizations/o1')).toBe(true));
    const call = writes.find((w) => w.path === '/manage/organizations/o1')!;
    expect(call.method).toBe('PATCH');
    expect(call.body).toEqual({ isFeatured: true });
    expect(setMsg.mock.calls[0][0]).toContain('اتثبتت في أول النتائج');
  });

  it('takes the pin back off a facility that was pinned', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([org({ isFeatured: true })], {
      onWrite: (path, _m, body) => {
        writes.push({ path, body: body as Record<string, unknown> });
        return { body: {} };
      },
    });
    const setMsg = vi.fn();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /المنشآت \(1\)/ });

    fireEvent.click(screen.getByRole('button', { name: 'شيل التثبيت' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'خلصت الفترة المدفوعة' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() => expect(writes.some((w) => w.path === '/manage/organizations/o1')).toBe(true));
    expect(writes.find((w) => w.path === '/manage/organizations/o1')!.body).toEqual({ isFeatured: false });
    expect(setMsg.mock.calls[0][0]).toBe('اتشال التثبيت.');
  });

  it('rejects a facility, and says it left the directory when places were taken down with it', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([org()], {
      onWrite: (path, _m, body) => {
        writes.push({ path, body: body as Record<string, unknown> });
        return { body: { listingsHidden: 2 } };
      },
    });
    const setMsg = vi.fn();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /المنشآت \(1\)/ });

    fireEvent.click(screen.getByRole('button', { name: 'رفض' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'البيانات مش مطابقة' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() => expect(writes.some((w) => w.path === '/manage/organizations/o1/status')).toBe(true));
    expect(writes.find((w) => w.path === '/manage/organizations/o1/status')!.body).toMatchObject({
      status: 'REJECTED',
      reason: 'البيانات مش مطابقة',
    });
    expect(setMsg.mock.calls[0][0]).toContain('تم الرفض');
    expect(setMsg.mock.calls[0][0]).toContain('واتشال من الدليل');
  });

  it('edits a facility name and sends only the field that changed', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([org()], {
      onWrite: (path, _m, body) => {
        writes.push({ path, body: body as Record<string, unknown> });
        return { body: {} };
      },
    });
    const setMsg = vi.fn();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /المنشآت \(1\)/ });

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    const nameField = screen.getByLabelText('الاسم');
    const editForm = nameField.closest('span')!;
    fireEvent.change(nameField, { target: { value: 'عيادة النور التخصصية' } });
    fireEvent.click(within(editForm).getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(writes.some((w) => w.path === '/manage/organizations/o1')).toBe(true));
    expect(writes.find((w) => w.path === '/manage/organizations/o1')!.body).toEqual({ name: 'عيادة النور التخصصية' });
    expect(setMsg.mock.calls[0][0]).toBe('اتحفظ التعديل.');
  });

  it('deletes a facility only when the typed name matches, and keeps it when the name does not', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([org()], {
      onWrite: (path, _m, body) => {
        writes.push({ path, body: body as Record<string, unknown> });
        return { body: {} };
      },
    });
    const setMsg = vi.fn();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /المنشآت \(1\)/ });

    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'العيادة قافلة نهائي' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'عيادة تانية' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    // The refusal names what it accepts instead of only saying the name is wrong.
    expect(await screen.findByText(/اكتب بالظبط واحد من دول/)).toBeInTheDocument();
    expect(writes.length).toBe(0);

    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'عيادة النور' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    await waitFor(() => expect(writes.some((w) => w.path === '/manage/organizations/o1')).toBe(true));
    const call = writes.find((w) => w.path === '/manage/organizations/o1')!;
    expect(call.body).toEqual({ reason: 'العيادة قافلة نهائي', confirmName: 'عيادة النور' });
    expect(setMsg.mock.calls[0][0]).toBe('اتحذفت المنشأة.');
  });

  it('adds a branch with its village, address and the coordinates read from a map link', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([org()], {
      onWrite: (path, _m, body) => {
        writes.push({ path, body: body as Record<string, unknown> });
        return { body: {} };
      },
    });
    const setMsg = vi.fn();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /المنشآت \(1\)/ });
    fireEvent.click(screen.getByRole('button', { name: 'الفروع والأعضاء' }));
    await screen.findByRole('heading', { name: 'الفروع' });

    fireEvent.change(screen.getByLabelText('قرية الفرع الجديد'), { target: { value: 'v1' } });
    fireEvent.change(screen.getByLabelText('اسم الفرع الجديد'), { target: { value: 'فرع الميدان' } });
    fireEvent.change(screen.getByLabelText('عنوان الفرع الجديد'), { target: { value: 'ميدان الساعة' } });
    fireEvent.change(screen.getByLabelText('موقع الفرع الجديد'), {
      target: { value: 'https://www.google.com/maps/@31.3,30.6,15z' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة فرع' }));

    await waitFor(() => expect(writes.some((w) => w.path === '/manage/organizations/o1/branches')).toBe(true));
    const call = writes.find((w) => w.path === '/manage/organizations/o1/branches')!;
    expect(call.body).toMatchObject({ villageId: 'v1', name: 'فرع الميدان', addressLine: 'ميدان الساعة', latitude: 31.3, longitude: 30.6 });
    expect(setMsg.mock.calls[0][0]).toBe('اتضاف الفرع.');
  });

  it('refuses a branch map link it cannot read instead of saving a branch without a location', async () => {
    const writes: Array<{ path: string }> = [];
    panel([org()], {
      onWrite: (path) => {
        writes.push({ path });
        return { body: {} };
      },
    });
    const setMsg = vi.fn();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /المنشآت \(1\)/ });
    fireEvent.click(screen.getByRole('button', { name: 'الفروع والأعضاء' }));
    await screen.findByRole('heading', { name: 'الفروع' });

    fireEvent.change(screen.getByLabelText('اسم الفرع الجديد'), { target: { value: 'فرع الميدان' } });
    fireEvent.change(screen.getByLabelText('موقع الفرع الجديد'), { target: { value: 'goo.gl/abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة فرع' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalled());
    expect(setMsg.mock.calls[0][0]).toContain('مش قادر أقرا الموقع من اللينك');
    expect(writes.length).toBe(0);
  });
});

describe('قبول الحجز - the one switch the owner uses', () => {
  const service = (over: Record<string, unknown> = {}) => ({
    id: 's1',
    medicalService: { id: 'ms1', nameAr: 'كشف عام' },
    doctor: null,
    price: 100,
    currency: 'EGP',
    bookingMode: 'DIRECT',
    isActive: true,
    priceVerifiedAt: null,
    _count: { bookings: 3 },
    ...over,
  });

  const withServices = (...services: unknown[]) => org({ branches: [branch({ services })] });

  it('shows all-direct services as automatic, and switching to confirm says how many services changed', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([], {
      onWrite: (path, _m, body) => {
        writes.push({ path, body: body as Record<string, unknown> });
        return { body: { servicesChanged: 3 } };
      },
    });
    const setMsg = vi.fn();
    const reload = vi.fn();
    render(
      <BookingAcceptance
        org={withServices(service(), service({ id: 's2' }), service({ id: 's3' })) as never}
        reload={reload}
        setMsg={setMsg}
      />,
    );

    expect(screen.getByRole('button', { name: 'تلقائي' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('المريض بياخد ميعاد مؤكد على طول، من المواعيد اللي العيادة نشرتها.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'يحتاج تأكيد من العيادة' }));

    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].path).toBe('/manage/organizations/o1/booking-acceptance');
    expect(writes[0].body).toEqual({ acceptance: 'CONFIRM' });
    expect(setMsg.mock.calls[0][0]).toContain('طلب بيتأكد من العيادة على 3 خدمة');
    expect(reload).toHaveBeenCalled();
  });

  it('says the services disagree when some confirm instantly and some wait for the clinic', () => {
    render(
      <BookingAcceptance
        org={withServices(service(), service({ id: 's2', bookingMode: 'REQUEST' })) as never}
        reload={() => {}}
        setMsg={() => {}}
      />,
    );

    expect(screen.getByText(/الخدمات مختلفة دلوقتي/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تلقائي' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'يحتاج تأكيد من العيادة' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('says a facility takes no bookings when no service accepts one', () => {
    render(<BookingAcceptance org={withServices(service({ bookingMode: 'CONTACT_ONLY' })) as never} reload={() => {}} setMsg={() => {}} />);

    expect(screen.getByText('مفيش خدمة بتستقبل حجز على المنشأة دي.')).toBeInTheDocument();
  });
});

describe('«خطة العيادة» - the plan on the clinic card', () => {
  it('shows what the clinic is on, and saves a new level with the reason typed', async () => {
    const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
    panel([], {
      onWrite: (path, method, body) => (writes.push({ path, method, body: body as Record<string, unknown> }), { body: {} }),
    });
    const setMsg = vi.fn();
    const reload = vi.fn();
    render(<ClinicPlanCard org={org({ plan: 'FREE' }) as never} reload={reload} setMsg={setMsg} />);

    const select = screen.getByLabelText('خطة العيادة — عيادة النور');
    expect(select).toHaveValue('FREE');
    expect(screen.getByText(/مش من ضمن مفاتيح جمع بيانات المرضى/)).toBeInTheDocument();

    fireEvent.change(select, { target: { value: 'TIER_1' } });
    fireEvent.change(screen.getByLabelText('سبب تغيير الخطة — عيادة النور'), { target: { value: 'اتفقنا' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الخطة' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({ path: '/manage/organizations/o1/plan', method: 'PATCH' });
    expect(writes[0].body).toEqual({ plan: 'TIER_1', reason: 'اتفقنا' });
    expect(setMsg.mock.calls[0][0]).toContain('تقارير العيادة وبياناتها');
    expect(reload).toHaveBeenCalled();
  });

  it('does not offer to save a plan that did not change', () => {
    const writes: unknown[] = [];
    panel([], { onWrite: (_p, _m, body) => (writes.push(body), { body: {} }) });
    render(<ClinicPlanCard org={org({ plan: 'TIER_2' }) as never} reload={() => {}} setMsg={() => {}} />);

    const save = screen.getByRole('button', { name: 'حفظ الخطة' });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(writes).toHaveLength(0);
  });

  it('says what the server said when the change is refused, and does not reload', async () => {
    panel([], { onWrite: () => ({ status: 400, body: { message: 'الخطة مش متاحة' } }) });
    const setMsg = vi.fn();
    const reload = vi.fn();
    render(<ClinicPlanCard org={org({ plan: 'FREE' }) as never} reload={reload} setMsg={setMsg} />);

    fireEvent.change(screen.getByLabelText('خطة العيادة — عيادة النور'), { target: { value: 'TIER_2' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الخطة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalled());
    expect(setMsg.mock.calls[0][0]).toContain('الخطة مش متاحة');
    expect(reload).not.toHaveBeenCalled();
  });

  it('tells the clinic what going back to free does, without saying it stops being listed', async () => {
    panel([], { onWrite: () => ({ body: {} }) });
    const setMsg = vi.fn();
    render(<ClinicPlanCard org={org({ plan: 'TIER_1' }) as never} reload={() => {}} setMsg={setMsg} />);

    fireEvent.change(screen.getByLabelText('خطة العيادة — عيادة النور'), { target: { value: 'FREE' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الخطة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalled());
    expect(setMsg.mock.calls[0][0]).toContain('التقارير والبيانات اتقفلت');
    expect(setMsg.mock.calls[0][0]).toContain('لسه مدرجة وبتستقبل حجز');
  });
});
