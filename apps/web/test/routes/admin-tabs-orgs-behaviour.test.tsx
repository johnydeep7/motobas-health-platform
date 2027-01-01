import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OrgsTab } from '../../app/admin/manage/tabs/OrgsTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «المنشآت»: the facility list and the switches the owner actually uses on it. The assertions are about what the row
// says and the exact call behind each button — creating a facility, verifying it, suspending it, and the two settings
// that decide how bookings behave.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const branch = (over: Record<string, unknown> = {}) => ({
  id: 'b1',
  name: 'فرع مطوبس',
  addressLine: 'شارع ١',
  isActive: true,
  phone: '01000000000',
  directions: null,
  village: { id: 'v1', nameAr: 'مطوبس' },
  services: [
    {
      id: 's1',
      bookingMode: 'DIRECT',
      isActive: true,
      price: null,
      priceVerifiedAt: null,
      currency: 'EGP',
      durationMinutes: 30,
      capacity: 1,
      bufferMinutes: 0,
      homeCollectionAvailable: false,
      acceptsOnlinePayment: false,
      preparationInstructions: null,
      medicalService: { id: 'ms1', nameAr: 'كشف أطفال' },
      doctor: null,
      _count: { bookings: 0 },
    },
  ],
  ...over,
});

const org = (over: Record<string, unknown> = {}) => ({
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  specialtyAr: 'أطفال',
  verificationStatus: 'PENDING',
  paymentDestination: 'PLATFORM',
  paymentAccount: null,
  cancelCutoffHours: null,
  isFeatured: false,
  branches: [branch()],
  _count: { memberships: 3 },
  ...over,
});

const places = [{ id: 'g1', nameAr: 'كفر الشيخ', districts: [{ id: 'd1', nameAr: 'مطوبس', villages: [{ id: 'v1', nameAr: 'مطوبس' }] }] }];

const members = [
  {
    id: 'm1',
    role: 'OWNER',
    status: 'ACTIVE',
    branchName: null,
    userId: 'u1',
    displayName: 'أحمد سعيد',
    email: 'a@example.com',
    userStatus: 'ACTIVE',
  },
  {
    id: 'm2',
    role: 'RECEPTION',
    status: 'INVITED',
    branchName: 'فرع مطوبس',
    userId: 'u2',
    displayName: 'سامي',
    email: null,
    userStatus: 'ACTIVE',
  },
];

type Rows = {
  orgs?: unknown[];
  write?: { status?: number; body: unknown };
  status?: { status?: number; body: unknown };
  del?: { status?: number; body: unknown };
};

function routes(rows: Rows = {}) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (method === 'GET') {
      if (path.startsWith('/manage/organizations/') && path.endsWith('/members')) return { body: members };
      if (path === '/manage/organizations') return { body: rows.orgs ?? [org()] };
      if (path === '/manage/places') return { body: places };
      if (path === '/manage/medical-services') return { body: [{ id: 'ms1', nameAr: 'كشف أطفال', isActive: true }] };
      if (path === '/manage/doctors') return { body: [] };
      return undefined;
    }
    if (method === 'DELETE') return rows.del ?? { body: {} };
    if (path.endsWith('/status')) return rows.status ?? { body: {} };
    return rows.write ?? { body: {} };
  });
}

const sent = (calls: Array<{ url: string; init?: RequestInit }>, method: string, part: string) => {
  const hit = calls.find((c) => (c.init?.method ?? 'GET') === method && c.url.includes(part));
  return hit ? JSON.parse(String(hit.init!.body)) : undefined;
};

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«المنشآت» - the facility list and what the owner changes on it', () => {
  it('shows each facility with its type, standing, payment route and member count', async () => {
    routes();
    render(<OrgsTab setMsg={() => {}} />);

    expect(await screen.findByRole('heading', { name: /عيادة النور/ })).toBeInTheDocument();
    expect(screen.getByText(/عيادة · أطفال · قيد المراجعة/)).toBeInTheDocument();
    expect(screen.getByText(/مش مثبتة/)).toBeInTheDocument();
    expect(screen.getByText(/الدفع الأونلاين: على حساب المنصة/)).toBeInTheDocument();
    expect(screen.getByText(/الأعضاء: ٣/)).toBeInTheDocument();
  });

  it('creates a facility on its own, sending only what the form holds', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.change(screen.getByLabelText('اسم المنشأة'), { target: { value: 'معمل الشفاء' } });
    fireEvent.change(screen.getByLabelText('النوع'), { target: { value: 'LABORATORY' } });
    fireEvent.click(screen.getByRole('button', { name: 'إنشاء المنشأة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('تم إنشاء المنشأة.'));
    expect(sent(calls, 'POST', '/manage/organizations')).toEqual({ name: 'معمل الشفاء', type: 'LABORATORY', status: 'UNVERIFIED' });
    expect(screen.getByLabelText('اسم المنشأة')).toHaveValue('');
  });

  it('creates a facility with its first branch and its owner account in the same call', async () => {
    const setMsg = vi.fn();
    const { calls } = routes({ write: { body: { owner: { temporaryPassword: 'Temp-Pass-1234' } } } });
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.change(screen.getByLabelText('اسم المنشأة'), { target: { value: 'عيادة جديدة' } });
    fireEvent.click(screen.getByLabelText('إضافة فرع'));
    fireEvent.change(await screen.findByLabelText('القرية'), { target: { value: 'v1' } });
    fireEvent.change(screen.getByLabelText('اسم الفرع'), { target: { value: 'الفرع الأول' } });
    fireEvent.change(screen.getByLabelText('العنوان'), { target: { value: 'شارع ٢' } });
    fireEvent.click(screen.getByLabelText('إضافة حساب مالك'));
    fireEvent.change(await screen.findByLabelText('إيميل المالك'), { target: { value: 'owner@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'إنشاء المنشأة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('تم إنشاء المنشأة. كلمة مرور مؤقت للمالك: Temp-Pass-1234 (يظهر مرة واحدة)'));
    expect(sent(calls, 'POST', '/manage/organizations')).toEqual({
      name: 'عيادة جديدة',
      type: 'CLINIC',
      status: 'UNVERIFIED',
      branch: { villageId: 'v1', name: 'الفرع الأول', addressLine: 'شارع ٢', phone: undefined },
      owner: { email: 'owner@example.com', displayName: undefined, temporaryPassword: undefined },
    });
  });

  it("shows the API's own Arabic when the facility is refused", async () => {
    const setMsg = vi.fn();
    routes({ write: { status: 409, body: { messageAr: 'المنشأة موجودة بالفعل.' } } });
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.change(screen.getByLabelText('اسم المنشأة'), { target: { value: 'عيادة النور' } });
    fireEvent.click(screen.getByRole('button', { name: 'إنشاء المنشأة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('المنشأة موجودة بالفعل.'));
  });

  it('verifies a facility with the reason, and says whether the place was listed or linked', async () => {
    const setMsg = vi.fn();
    const { calls } = routes({ status: { body: { listing: { created: true, listingName: 'عيادة النور' } } } });
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'توثيق' })[0]);
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'اتأكدنا من الترخيص' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() =>
      expect(setMsg).toHaveBeenCalledWith('تم التوثيق، واتضاف «عيادة النور» للدليل. تحت، جنب كل عضو، تقدر تحدد كلمة مرور المالك دلوقتي.'),
    );
    expect(sent(calls, 'POST', '/manage/organizations/o1/status')).toEqual({ status: 'VERIFIED', reason: 'اتأكدنا من الترخيص' });
  });

  it('suspends a facility and says the place left the directory when it did', async () => {
    const setMsg = vi.fn();
    const { calls } = routes({ status: { body: { listingsHidden: 2 } } });
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'إيقاف' })[0]);
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'شكاوى متكررة' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() =>
      expect(setMsg).toHaveBeenCalledWith(
        'تم الإيقاف: المكان مش هيستقبل حجوزات إلكترونية. صفحته في الدليل فضلت شغالة، والحجوزات القائمة زي ما هي. واتشال من الدليل.',
      ),
    );
    expect(sent(calls, 'POST', '/manage/organizations/o1/status')).toEqual({ status: 'SUSPENDED', reason: 'شكاوى متكررة' });
  });

  it('pins a facility to the top and says the «إعلان» mark needs the switch open', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'ثبّتها في الأول' })[0]);
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'حملة الشهر' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() =>
      expect(setMsg).toHaveBeenCalledWith(
        'اتثبتت في أول النتائج. العلامة «إعلان» بتظهر بس لما مفتاح التثبيت مفتوح في «المفاتيح والمساحات».',
      ),
    );
    expect(sent(calls, 'PATCH', '/manage/organizations/o1')).toEqual({ isFeatured: true });
  });

  it('refuses a cancel window that is not a whole number of hours between 0 and 168', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.change(screen.getByLabelText('ساعات الإلغاء قبل الميعاد — عيادة النور'), { target: { value: '500' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'حفظ' })[0]);

    expect(setMsg).toHaveBeenCalledWith('اكتب عدد ساعات صحيح من ٠ لـ ١٦٨، أو سيب الخانة فاضية للافتراضي (ساعتين).');
    expect(calls.some((c) => c.init?.method === 'PATCH' && c.url.includes('cancel-cutoff'))).toBe(false);
  });

  it('saves the cancel window, and an empty field means back to the default', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.change(screen.getByLabelText('ساعات الإلغاء قبل الميعاد — عيادة النور'), { target: { value: '6' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'حفظ' })[0]);

    await waitFor(() =>
      expect(setMsg).toHaveBeenCalledWith('اتظبطت: المريض يقدر يلغي أو يغيّر الميعاد لحد 6 ساعة قبل الزيارة. العيادة تقدر تلغي في أي وقت.'),
    );
    expect(sent(calls, 'PATCH', '/manage/organizations/o1/cancel-cutoff')).toEqual({ hours: 6 });
  });

  it('sets booking acceptance for every service at once', async () => {
    const setMsg = vi.fn();
    const { calls } = routes({ write: { body: { servicesChanged: 4 } } });
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.click(screen.getByRole('button', { name: 'يحتاج تأكيد من العيادة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتظبطت: الحجز بقى طلب بيتأكد من العيادة على 4 خدمة.'));
    expect(sent(calls, 'PATCH', '/manage/organizations/o1/booking-acceptance')).toEqual({ acceptance: 'CONFIRM' });
  });

  it('opens the branches and members, and adds a member with a reason', async () => {
    const setMsg = vi.fn();
    const { calls } = routes({ write: { body: { temporaryPassword: 'Temp-Member-99' } } });
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.click(screen.getByRole('button', { name: 'الفروع والأعضاء' }));

    expect(await screen.findByText(/أحمد سعيد/)).toBeInTheDocument();
    expect(screen.getByText(/سامي/)).toBeInTheDocument();
    expect(screen.getAllByText(/فرع مطوبس/).length).toBeGreaterThan(1);
    expect(screen.getAllByText(/كشف أطفال/).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText('إيميل العضو'), { target: { value: 'new@example.com' } });
    fireEvent.change(screen.getByLabelText('سبب الإضافة'), { target: { value: 'استقبال جديد' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة عضو' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتضاف العضو. كلمة مرور مؤقت: Temp-Member-99 (يظهر مرة واحدة)'));
    expect(sent(calls, 'POST', '/manage/organizations/o1/members')).toEqual({
      email: 'new@example.com',
      displayName: undefined,
      role: 'RECEPTION',
      branchId: undefined,
      reason: 'استقبال جديد',
    });
  });

  it('adds a branch to the facility it belongs to', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });
    fireEvent.click(screen.getByRole('button', { name: 'الفروع والأعضاء' }));

    fireEvent.change(await screen.findByLabelText('قرية الفرع الجديد'), { target: { value: 'v1' } });
    fireEvent.change(screen.getByLabelText('اسم الفرع الجديد'), { target: { value: 'فرع تاني' } });
    fireEvent.change(screen.getByLabelText('عنوان الفرع الجديد'), { target: { value: 'شارع ٣' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة فرع' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتضاف الفرع.'));
    expect(sent(calls, 'POST', '/manage/organizations/o1/branches')).toEqual({
      villageId: 'v1',
      name: 'فرع تاني',
      addressLine: 'شارع ٣',
      phone: undefined,
    });
  });

  it('refuses a map link it cannot read, before anything is sent', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });
    fireEvent.click(screen.getByRole('button', { name: 'الفروع والأعضاء' }));

    fireEvent.change(await screen.findByLabelText('قرية الفرع الجديد'), { target: { value: 'v1' } });
    fireEvent.change(screen.getByLabelText('اسم الفرع الجديد'), { target: { value: 'فرع تاني' } });
    fireEvent.change(screen.getByLabelText('عنوان الفرع الجديد'), { target: { value: 'شارع ٣' } });
    fireEvent.change(screen.getByLabelText('موقع الفرع الجديد'), { target: { value: 'كلام مش لينك' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة فرع' }));

    expect(setMsg).toHaveBeenCalledWith('مش قادر أقرا الموقع من اللينك. الصق لينك طويل من جوجل ماب أو اكتب الإحداثيات كده: 31.30,30.60.');
    expect(calls.some((c) => c.init?.method === 'POST')).toBe(false);
  });

  it('adds a service to a branch with its price and booking mode', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });
    fireEvent.click(screen.getByRole('button', { name: 'الفروع والأعضاء' }));
    await screen.findByLabelText('الخدمة');

    fireEvent.change(screen.getByLabelText('الخدمة'), { target: { value: 'ms1' } });
    fireEvent.change(screen.getByLabelText('السعر'), { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة خدمة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتضافت الخدمة للفرع.'));
    expect(sent(calls, 'POST', '/manage/branches/b1/services')).toEqual({
      medicalServiceId: 'ms1',
      bookingMode: 'DIRECT',
      price: 150,
    });
  });

  it('confirms a service price so patients can see it', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });
    fireEvent.click(screen.getByRole('button', { name: 'الفروع والأعضاء' }));
    await screen.findByRole('button', { name: 'تأكيد السعر' });

    fireEvent.click(screen.getByRole('button', { name: 'تأكيد السعر' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتأكد السعر، المرضى هيشوفوه.'));
    expect(sent(calls, 'PATCH', '/manage/branches/b1/services/s1')).toEqual({ priceVerified: true });
  });

  it('renames a branch and keeps the rest of it as it was', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });
    fireEvent.click(screen.getByRole('button', { name: 'الفروع والأعضاء' }));
    await screen.findByLabelText('الخدمة');

    fireEvent.click(screen.getAllByRole('button', { name: 'تعديل' })[1]);
    fireEvent.change(screen.getByDisplayValue('فرع مطوبس'), { target: { value: 'فرع مطوبس الجديد' } });
    const saves = screen.getAllByRole('button', { name: 'حفظ' });
    fireEvent.click(saves[saves.length - 1]);

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتحفظ التعديل.'));
    expect(sent(calls, 'PATCH', '/manage/organizations/o1/branches/b1')).toEqual({ name: 'فرع مطوبس الجديد' });
  });

  it('stops a member of the facility with a reason', async () => {
    const { calls } = routes();
    render(<OrgsTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });
    fireEvent.click(screen.getByRole('button', { name: 'الفروع والأعضاء' }));
    await screen.findByLabelText('الخدمة');

    fireEvent.click(screen.getByRole('button', { name: 'إيقاف العضو' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'ساب الشغل' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() =>
      expect(sent(calls, 'POST', '/manage/organizations/o1/members/m1/status')).toEqual({ status: 'REVOKED', reason: 'ساب الشغل' }),
    );
  });

  it('deletes a facility only after the reason and the exact name are typed', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'حذف' })[0]);
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'اتقفلت' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'عيادة النور' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتحذفت المنشأة.'));
    expect(sent(calls, 'DELETE', '/manage/organizations/o1')).toEqual({ reason: 'اتقفلت', confirmName: 'عيادة النور' });
  });
});

describe('a facility that was suspended and comes back', () => {
  it('offers «إعادة التفعيل» instead of «توثيق», and says it is taking bookings again and linked to its place', async () => {
    const setMsg = vi.fn();
    const { calls } = routes({
      orgs: [org({ verificationStatus: 'SUSPENDED' })],
      status: { body: { listing: { created: false, listingName: 'عيادة النور' } } },
    });
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    expect(screen.queryByRole('button', { name: 'توثيق' })).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'إعادة التفعيل' })[0]);
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'خلصت الشكاوى' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() =>
      expect(setMsg).toHaveBeenCalledWith(
        'تمت إعادة التفعيل: المنشأة رجعت موثقة وبتستقبل حجوزات، ومربوطة بـ«عيادة النور» في الدليل.',
      ),
    );
    expect(sent(calls, 'POST', '/manage/organizations/o1/status')).toEqual({ status: 'VERIFIED', reason: 'خلصت الشكاوى' });
  });

  it('says only what happened when the facility has no place in the directory', async () => {
    const setMsg = vi.fn();
    const { calls } = routes({ orgs: [org({ verificationStatus: 'SUSPENDED' })], status: { body: { listing: null } } });
    render(<OrgsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'إعادة التفعيل' })[0]);
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'خلصت الشكاوى' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('تمت إعادة التفعيل: المنشأة رجعت موثقة وبتستقبل حجوزات.'));
    expect(sent(calls, 'POST', '/manage/organizations/o1/status')).toEqual({ status: 'VERIFIED', reason: 'خلصت الشكاوى' });
  });
});
