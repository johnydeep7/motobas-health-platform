import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { adminPanelFetch, ADMIN_ANALYTICS_EMPTY } from '../helpers/admin-panel';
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
  notes: null,
  verificationStatus: 'UNVERIFIED',
  organization: null,
  sources: [{ label: 'دليل مطوبس', url: 'https://example.com/listing' }],
  hours: [],
};
const user = {
  id: 'u1',
  displayName: 'منى حسن',
  email: 'mona@example.com',
  phone: '01004419520',
  status: 'ACTIVE',
  memberships: [{ id: 'm1', role: 'OWNER', status: 'ACTIVE', organization: { id: 'o1', name: 'عيادة النور' } }],
  patientProfile: null,
  doctorProfile: null,
};
const payment = {
  id: 'p1',
  status: 'PAID',
  amountCents: 15000,
  currency: 'EGP',
  provider: 'paymob',
  destination: 'PLATFORM',
  paidAt: '2026-12-06T10:00:00Z',
  createdAt: '2026-12-06T09:50:00Z',
  bookingReference: 'MTB-1234567890',
  bookingStatus: 'CONFIRMED',
  serviceName: 'كشف باطنة',
  branchName: 'الفرع الرئيسي',
  organizationName: 'عيادة النور',
};

const panel = (overrides?: (url: string, init?: RequestInit) => Reply | undefined) =>
  adminPanelFetch(
    {
      organizations: [org],
      listings: { items: [listing] },
      payments: { payments: [payment] },
      analytics: ADMIN_ANALYTICS_EMPTY,
      users: [user],
    },
    overrides,
  );

// A kept section stays in the page, so a label can be in two of them at once: the read is scoped to the one on screen.
const editField = (label: string, current: string) =>
  (inVisiblePanel().getAllByLabelText(label) as HTMLInputElement[]).filter((i) => i.value === current).at(-1) as HTMLInputElement;

async function openTab(name: string) {
  render(<ManagePage />);
  await screen.findByText('المنشآت (1)');
  fireEvent.click(screen.getByRole('link', { name }));
}

describe('admin panel: directory listings', () => {
  it('links a listing to an organization after a reason', async () => {
    const api = panel((url, init) => (init?.method === 'POST' && url.endsWith('/directory-listings/l1/link') ? { body: {} } : undefined));
    await openTab('الأماكن');

    expect(await screen.findByText(/مش مربوط بمنشأة/)).toBeInTheDocument();
    // The row prints the source as a name; the address stays on the link.
    expect(screen.getByText('example.com/listing')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('المنشأة'), { target: { value: 'o1' } });
    fireEvent.change(screen.getByLabelText('سبب الربط'), { target: { value: 'نفس العنوان والتليفون' } });
    fireEvent.click(screen.getByRole('button', { name: 'ربط بمنشأة' }));

    expect(await screen.findByText('اتربط المكان بالمنشأة. صفحة المكان هتعرض مواعيدها المتاحة.')).toBeInTheDocument();
    const sent = api.calls.find((c) => c.url.endsWith('/directory-listings/l1/link'));
    expect(JSON.parse(String(sent?.init?.body))).toEqual({ organizationId: 'o1', reason: 'نفس العنوان والتليفون' });
  });

  it('refuses to link without picking an organization', async () => {
    const api = panel();
    await openTab('الأماكن');
    await screen.findByText(/مش مربوط بمنشأة/);
    fireEvent.change(screen.getByLabelText('سبب الربط'), { target: { value: 'نفس العنوان' } });
    fireEvent.click(screen.getByRole('button', { name: 'ربط بمنشأة' }));
    expect(await screen.findByText('اختار المنشأة الأول.')).toBeInTheDocument();
    expect(api.calls.some((c) => c.url.endsWith('/link'))).toBe(false);
  });

  it('bulk verifies every unverified listing that is showing', async () => {
    const api = panel((url, init) => (init?.method === 'POST' && url.endsWith('/directory-listings/l1/review') ? { body: {} } : undefined));
    await openTab('الأماكن');
    await screen.findByText('توثيق كل اللي لسه مش متأكد منه (1)');

    fireEvent.change(screen.getByLabelText('سبب التوثيق الجماعي'), { target: { value: 'مراجعة دليل 2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'توثيق 1' }));

    expect(await screen.findByText('اتوثّق 1 مكان.')).toBeInTheDocument();
    expect(JSON.parse(String(api.calls.find((c) => c.url.endsWith('/directory-listings/l1/review'))?.init?.body))).toEqual({
      decision: 'VERIFIED',
      reason: 'مراجعة دليل 2026',
    });
  });

  it('filters the listing list by search text', async () => {
    panel();
    await openTab('الأماكن');
    await screen.findByText('عيادة الرحمة');
    expect(screen.getByText('ظاهر 1')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('بحث في الأماكن'), { target: { value: 'مستشفى' } });
    expect(await screen.findByText('مفيش مكان مطابق للبحث أو الفلتر.')).toBeInTheDocument();
  });

  it('flips a verified listing back to unverified with a reason', async () => {
    const verified = { ...listing, verificationStatus: 'VERIFIED' };
    const api = panel((url, init) => {
      if (url.includes('/manage/directory-listings') && (!init || init.method === 'GET' || init.method === undefined))
        return { body: { items: [verified] } };
      if (init?.method === 'POST' && url.endsWith('/directory-listings/l1/review')) return { body: {} };
      return undefined;
    });
    await openTab('الأماكن');
    await screen.findByRole('button', { name: 'إرجاع لغير موثق' });

    fireEvent.click(screen.getByRole('button', { name: 'إرجاع لغير موثق' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'البيانات قديمة' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    expect(await screen.findByText('رجع عيادة الرحمة غير موثق.')).toBeInTheDocument();
    expect(JSON.parse(String(api.calls.find((c) => c.url.endsWith('/directory-listings/l1/review'))?.init?.body))).toEqual({
      decision: 'UNVERIFIED',
      reason: 'البيانات قديمة',
    });
  });
});

describe('admin panel: places', () => {
  it('renames a district and a village from the places tab', async () => {
    const api = panel((url, init) => {
      if (init?.method === 'PATCH' && url.endsWith('/manage/districts/d1')) return { body: {} };
      if (init?.method === 'PATCH' && url.endsWith('/manage/villages/v1')) return { body: {} };
      return undefined;
    });
    await openTab('القرى والمراكز');
    expect(await screen.findByText(/· مطوبس \(2 فرع\)/)).toBeInTheDocument();

    fireEvent.click(inVisiblePanel().getAllByText('تعديل')[0]);
    fireEvent.change(editField('اسم المركز', 'مطوبس'), { target: { value: 'مركز مطوبس' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('اتحفظ التعديل.')).toBeInTheDocument();

    fireEvent.click(inVisiblePanel().getAllByText('تعديل')[1]);
    fireEvent.change(editField('اسم القرية', 'مطوبس'), { target: { value: 'مطوبس البلد' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/manage/villages/v1'))).toBe(true));
    expect(JSON.parse(String(api.calls.find((c) => c.url.endsWith('/manage/villages/v1'))?.init?.body))).toEqual({ nameAr: 'مطوبس البلد' });
  });

  it('deletes a village only after the name is typed back', async () => {
    const api = panel((url, init) => (init?.method === 'DELETE' && url.endsWith('/manage/villages/v1') ? { body: {} } : undefined));
    await openTab('القرى والمراكز');
    await screen.findByText(/· مطوبس \(2 فرع\)/);

    fireEvent.click(inVisiblePanel().getAllByText('حذف')[0]);
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'مطوبس' } });
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'قرية مكررة' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/manage/villages/v1') && c.init?.method === 'DELETE')).toBe(true));
    expect(JSON.parse(String(api.calls.find((c) => c.init?.method === 'DELETE')?.init?.body))).toEqual({
      reason: 'قرية مكررة',
      confirmName: 'مطوبس',
    });
  });
});

describe('admin panel: users', () => {
  it('deletes a user when the name typed is the one the row shows, even though the row also has an email', async () => {
    // The row shows «منى حسن» and also her email. Typing the name she is shown must work: the confirmation exists to
    // slow a mis-click, not to make the admin guess which identifier the server prefers.
    const api = panel((url, init) =>
      init?.method === 'DELETE' && url.endsWith('/manage/users/u1') ? { body: { deleted: true } } : undefined,
    );
    await openTab('المستخدمين');
    await screen.findByText('المستخدمين (1)');

    fireEvent.click(inVisiblePanel().getAllByText('حذف')[0]);
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'منى حسن' } });
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'حساب مكرر' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/manage/users/u1') && c.init?.method === 'DELETE')).toBe(true));
  });

  it('suspends a user with a reason and shows the membership', async () => {
    const api = panel((url, init) => (init?.method === 'POST' && url.endsWith('/manage/users/u1/status') ? { body: {} } : undefined));
    await openTab('المستخدمين');
    expect(await screen.findByText('المستخدمين (1)')).toBeInTheDocument();
    expect(screen.getByText(/عضوية: عيادة النور \(مالك\)/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('سبب إجراء المستخدم'), { target: { value: 'شكاوى متكررة' } });
    fireEvent.click(screen.getByRole('button', { name: 'إيقاف الحساب' }));

    expect(await screen.findByText('اتوقف الحساب وخرج من كل الأجهزة.')).toBeInTheDocument();
    expect(JSON.parse(String(api.calls.find((c) => c.url.endsWith('/users/u1/status'))?.init?.body))).toEqual({
      status: 'SUSPENDED',
      reason: 'شكاوى متكررة',
    });
  });

  it('refuses the suspend without a reason', async () => {
    const api = panel();
    await openTab('المستخدمين');
    await screen.findByText('المستخدمين (1)');
    fireEvent.click(screen.getByRole('button', { name: 'إيقاف الحساب' }));
    expect(await screen.findByText('اكتب سبب 5 حروف على الأقل.')).toBeInTheDocument();
    expect(api.calls.some((c) => c.url.endsWith('/manage/users/u1/status'))).toBe(false);
  });

  it('sets a password the admin types, refusing a short one and stating the rule', async () => {
    const api = panel((url, init) =>
      init?.method === 'POST' && url.endsWith('/manage/users/u1/password') ? { body: { reset: true, generated: false } } : undefined,
    );
    await openTab('المستخدمين');
    await screen.findByText('المستخدمين (1)');

    fireEvent.click(screen.getByRole('button', { name: 'تعيين كلمة مرور' }));
    fireEvent.click(screen.getByLabelText('أكتبه أنا'));
    expect(screen.getByText('كلمة المرور لازم تكون 12 حرف على الأقل.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('كلمة المرور الجديدة'), { target: { value: 'short' } });
    fireEvent.change(screen.getByLabelText('سبب تغيير كلمة المرور'), { target: { value: 'طلب المستخدم' } });
    fireEvent.click(screen.getByRole('button', { name: 'تعيين كلمة المرور' }));

    expect(await screen.findByText('كلمة المرور لازم تكون 12 حرف على الأقل. المكتوب 5 حرف بس.')).toBeInTheDocument();
    expect(api.calls.some((c) => c.url.endsWith('/manage/users/u1/password'))).toBe(false);

    fireEvent.change(screen.getByLabelText('كلمة المرور الجديدة'), { target: { value: 'Clinic-Own-2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'تعيين كلمة المرور' }));

    expect(await screen.findByText(/اتعينت كلمة المرور على حساب mona@example.com/)).toBeInTheDocument();
    expect(JSON.parse(String(api.calls.find((c) => c.url.endsWith('/users/u1/password'))?.init?.body))).toEqual({
      mode: 'typed',
      temporaryPassword: 'Clinic-Own-2026',
      reason: 'طلب المستخدم',
    });
  });

  it('generates a strong password and shows it once, with a copy button and a warning', async () => {
    const api = panel((url, init) =>
      init?.method === 'POST' && url.endsWith('/manage/users/u1/password')
        ? { body: { reset: true, generated: true, password: 'Kd9-xR2!mQ7pLw4ZtBn8' } }
        : undefined,
    );
    await openTab('المستخدمين');
    await screen.findByText('المستخدمين (1)');

    fireEvent.click(screen.getByRole('button', { name: 'تعيين كلمة مرور' }));
    fireEvent.change(screen.getByLabelText('سبب تغيير كلمة المرور'), { target: { value: 'كلمة مرور جديد للمالك' } });
    fireEvent.click(screen.getByRole('button', { name: 'تعيين كلمة المرور' }));

    const issued = await screen.findByLabelText('كلمة المرور الجديدة');
    expect(issued).toHaveValue('Kd9-xR2!mQ7pLw4ZtBn8');
    expect(screen.getByText(/هتظهر مرة واحدة بس/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'نسخ كلمة المرور' })).toBeInTheDocument();
    expect(screen.getByText(/السيرفر مش بيحتفظ بيه غير مشفّر/)).toBeInTheDocument();
    expect(JSON.parse(String(api.calls.find((c) => c.url.endsWith('/users/u1/password'))?.init?.body))).toEqual({
      mode: 'generate',
      reason: 'كلمة مرور جديد للمالك',
    });
  });

  it('revokes a membership with a reason', async () => {
    const api = panel((url, init) => (init?.method === 'POST' && url.endsWith('/members/m1/status') ? { body: {} } : undefined));
    await openTab('المستخدمين');
    await screen.findByText('المستخدمين (1)');

    fireEvent.change(screen.getByLabelText('سبب إجراء المستخدم'), { target: { value: 'ساب العيادة' } });
    fireEvent.click(screen.getByRole('button', { name: 'فك العضوية' }));

    expect(await screen.findByText('اتفكت العضوية وخرج المستخدم من الأجهزة.')).toBeInTheDocument();
    expect(JSON.parse(String(api.calls.find((c) => c.url.endsWith('/members/m1/status'))?.init?.body))).toEqual({
      status: 'REVOKED',
      reason: 'ساب العيادة',
    });
  });
});

describe('admin panel: payments', () => {
  it('shows the paid total and the destination', async () => {
    panel();
    await openTab('المدفوعات');
    expect(await screen.findByText(/إجمالي المدفوع في الفترة: ١٥٠ جنيه/)).toBeInTheDocument();
    expect(screen.getByText(/كشف باطنة · ١٥٠ جنيه · حجز MTB-1234567890 · على حساب المنصة/)).toBeInTheDocument();
  });

  it('reloads with the status and period filters', async () => {
    const api = panel();
    await openTab('المدفوعات');
    await screen.findByText(/إجمالي المدفوع/);

    fireEvent.change(inVisiblePanel().getByLabelText('الحالة'), { target: { value: 'REFUND_DUE' } });
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('/manage/payments?days=30&status=REFUND_DUE'))).toBe(true));

    fireEvent.change(inVisiblePanel().getByLabelText('الفترة'), { target: { value: '90' } });
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('/manage/payments?days=90&status=REFUND_DUE'))).toBe(true));
  });
});

describe('admin panel: account', () => {
  it('saves a new display name after the current password', async () => {
    const api = panel((url, init) =>
      init?.method === 'PATCH' && url.endsWith('/manage/profile')
        ? { body: { displayName: 'أحمد سعيد محمد', email: 'admin@example.com' } }
        : undefined,
    );
    await openTab('حسابي وكلمة المرور');
    await screen.findByText('بيانات حسابي (الاسم والإيميل)');
    await waitFor(() => expect(screen.getByLabelText('الاسم')).toHaveValue('أحمد سعيد'));

    fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: 'أحمد سعيد محمد' } });
    const profilePassword = () => screen.getAllByLabelText('كلمة المرور الحالي').at(-1) as HTMLElement;
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بياناتي' }));
    expect(await screen.findByText('اكتب كلمة المرور الحالي لتأكيد التعديل.')).toBeInTheDocument();

    fireEvent.change(profilePassword(), { target: { value: 'Old-Pass-123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بياناتي' }));

    expect(await screen.findByText('اتحفظت بيانات حسابك.')).toBeInTheDocument();
    expect(JSON.parse(String(api.calls.find((c) => c.url.endsWith('/manage/profile'))?.init?.body))).toEqual({
      displayName: 'أحمد سعيد محمد',
      currentPassword: 'Old-Pass-123456',
    });
  });

  it('says there is nothing to save when the profile is untouched', async () => {
    const api = panel();
    await openTab('حسابي وكلمة المرور');
    await screen.findByText('بيانات حسابي (الاسم والإيميل)');
    await waitFor(() => expect(screen.getByLabelText('الاسم')).toHaveValue('أحمد سعيد'));
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بياناتي' }));
    expect(await screen.findByText('مفيش تغيير.')).toBeInTheDocument();
    expect(api.calls.some((c) => c.init?.method === 'PATCH')).toBe(false);
  });

  it('checks the new password rules before calling the API', async () => {
    const api = panel();
    await openTab('حسابي وكلمة المرور');
    await screen.findByText('تغيير كلمة مرور الإدارة');

    fireEvent.change(screen.getAllByLabelText('كلمة المرور الحالي')[0], { target: { value: 'Old-Pass-123456' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور الجديدة (16 حرف على الأقل)'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'تغيير كلمة المرور' }));
    expect(await screen.findByText(/كلمة المرور الجديدة لازم تكون 16 حرف على الأقل \(انت كاتب 5\)/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('كلمة المرور الجديدة (16 حرف على الأقل)'), { target: { value: 'Brand-New-Pass-1234' } });
    fireEvent.change(screen.getByLabelText('اكتب الجديد تاني'), { target: { value: 'Brand-New-Pass-9999' } });
    fireEvent.click(screen.getByRole('button', { name: 'تغيير كلمة المرور' }));
    expect(await screen.findByText('كلمة المرور الجديدة وتأكيدها مش متطابقين.')).toBeInTheDocument();
    expect(api.calls.some((c) => c.url.includes('change-password'))).toBe(false);
  });
});
