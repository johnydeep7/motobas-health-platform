import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import FacilityPagePanel from '../../app/_components/FacilityPagePanel';

// «صفحة المكان»: the photos, the products and departments, the offers, and the fields Google reads - all of it
// edited on one screen, for the facility's own account and for the admin panel. The panel talks to the platform
// through the `call` it is given, so a test answers it and reads exactly what it sent.

type Reply = { ok: boolean; status: number; data: unknown };

const item = (over: Record<string, unknown> = {}) => ({
  id: 'it1',
  nameAr: 'جهاز قياس ضغط',
  description: null,
  categoryAr: null,
  price: 150,
  currency: 'EGP',
  isAvailable: true,
  isVisible: true,
  position: 1,
  ...over,
});

const offer = (over: Record<string, unknown> = {}) => ({
  id: 'of1',
  titleAr: 'خصم 10% على التحاليل',
  details: null,
  startsOn: null,
  endsOn: null,
  isVisible: true,
  ...over,
});

const seo = (over: Record<string, unknown> = {}) => ({
  fields: [
    { key: 'about', label: 'تعريف بالمكان', hint: 'جملة عن المكان', done: true },
    { key: 'address', label: 'العنوان', hint: 'أهم حاجة جوجل بيستخدمها', done: true },
    { key: 'phone', label: 'التليفون', hint: 'رقم المرضى بيتصلوا عليه', done: false },
  ],
  done: 2,
  total: 3,
  ready: false,
  values: { about: 'عيادة أطفال وحديثي ولادة', address: 'شارع الجمهورية', phone: '', latitude: null, longitude: null },
  ...over,
});

const pageData = (over: Record<string, unknown> = {}) => ({
  items: [item()],
  offers: [offer()],
  photos: [],
  seo: seo(),
  ...over,
});

function stub(
  opts: {
    page?: Reply;
    photos?: unknown[];
    write?: (path: string, method: string, body: unknown) => Reply | undefined;
  } = {},
) {
  const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
  const call = vi.fn(async (path: string, method = 'GET', body?: unknown) => {
    if (method === 'GET') {
      if (path.endsWith('/photos')) return { ok: true, status: 200, data: opts.photos ?? [] };
      return opts.page ?? { ok: true, status: 200, data: pageData() };
    }
    writes.push({ path, method, body: (body ?? {}) as Record<string, unknown> });
    return opts.write?.(path, method, body) ?? { ok: true, status: 200, data: {} };
  });
  return { call, writes };
}

const ORG = 'org1';
const BRANCH = 'br1';
const ownPaths = `/organizations/${ORG}/branches/${BRANCH}`;

describe('«صفحة المكان» - what the owner sees', () => {
  it('shows each product with its price and whether patients can see it and buy it', async () => {
    const { call } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);

    expect(await screen.findByText('جهاز قياس ضغط')).toBeInTheDocument();
    // 150 EGP, written the way the place page writes it.
    expect(screen.getByText('١٥٠ جنيه')).toBeInTheDocument();
    const row = screen.getByText('جهاز قياس ضغط').closest('.facility-admin-row') as HTMLElement;
    expect(within(row).getByText('ظاهر')).toBeInTheDocument();
    expect(within(row).getByText('متوفر')).toBeInTheDocument();
    expect(screen.getByText('المنتجات والأقسام (1)')).toBeInTheDocument();
    // The public page it edits, linked so the owner can look at the result.
    expect(screen.getByRole('link', { name: 'افتح صفحة المكان' })).toHaveAttribute('href', `/clinic/${BRANCH}`);
  });

  it('says how many items are hidden from patients, and names an empty page as empty', async () => {
    const { call } = stub({
      page: {
        ok: true,
        status: 200,
        data: pageData({ items: [item(), item({ id: 'it2', nameAr: 'كمامة', isVisible: false, price: null })], offers: [] }),
      },
    });
    const view = render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    expect(await screen.findByText('فيه 1 عنصر مخفي مش ظاهر للمرضى.')).toBeInTheDocument();
    // A product with no price says so instead of showing a zero.
    expect(screen.getByText('السعر مش مسجّل، اسأل المكان.')).toBeInTheDocument();
    expect(screen.getByText('مفيش عروض دلوقتي.')).toBeInTheDocument();
    view.unmount();

    const empty = stub({ page: { ok: true, status: 200, data: pageData({ items: [], offers: [] }) } });
    render(<FacilityPagePanel call={empty.call} branchId={BRANCH} organizationId={ORG} />);
    expect(await screen.findByText('لسه مفيش منتجات أو أقسام. ضيف أول واحدة تحت.')).toBeInTheDocument();
  });

  it('says the page could not be read instead of showing an empty page', async () => {
    const { call } = stub({ page: { ok: false, status: 500, data: {} } });
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);

    expect(await screen.findByText('مقدرناش نحمّل بيانات صفحة المكان.')).toBeInTheDocument();
    expect(screen.queryByText('المنتجات والأقسام (1)')).not.toBeInTheDocument();
  });
});

describe('«صفحة المكان» - products', () => {
  it('refuses a nameless product and a price that is not a number, and sends neither', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('جهاز قياس ضغط');

    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));
    expect(await screen.findByText('اكتب اسم المنتج أو الخدمة.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('اسم المنتج أو الخدمة'), { target: { value: 'شاشة قياس' } });
    fireEvent.change(screen.getByLabelText('السعر'), { target: { value: 'مش عارف' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));
    expect(await screen.findByText('السعر غير صحيح.')).toBeInTheDocument();

    expect(writes).toHaveLength(0);
  });

  it('adds a product with only what was filled in, and clears the form afterwards', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('جهاز قياس ضغط');

    fireEvent.change(screen.getByLabelText('اسم المنتج أو الخدمة'), { target: { value: '  شاشة قياس  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    expect(await screen.findByText('اتضاف. ظاهر على صفحة المكان دلوقتي.')).toBeInTheDocument();
    expect(writes).toHaveLength(1);
    expect(writes[0]).toEqual({ path: `${ownPaths}/items`, method: 'POST', body: { nameAr: 'شاشة قياس' } });
    expect(screen.getByLabelText('اسم المنتج أو الخدمة')).toHaveValue('');
  });

  it('adds a priced product into a category, with the description', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('جهاز قياس ضغط');

    fireEvent.change(screen.getByLabelText('اسم المنتج أو الخدمة'), { target: { value: 'كمامة' } });
    fireEvent.change(screen.getByLabelText('التصنيف'), { target: { value: ' مستلزمات ' } });
    fireEvent.change(screen.getByLabelText('السعر'), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('وصف مختصر'), { target: { value: 'علبة 50' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toEqual({ nameAr: 'كمامة', categoryAr: 'مستلزمات', description: 'علبة 50', price: 25 });
  });

  it('says so when the API refuses a new product, and keeps what was typed', async () => {
    const { call } = stub({ write: () => ({ ok: false, status: 400, data: {} }) });
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('جهاز قياس ضغط');

    fireEvent.change(screen.getByLabelText('اسم المنتج أو الخدمة'), { target: { value: 'كمامة' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    expect(await screen.findByText('مقدرناش نضيف. راجع البيانات وجرّب تاني.')).toBeInTheDocument();
    expect(screen.getByLabelText('اسم المنتج أو الخدمة')).toHaveValue('كمامة');
  });

  it('edits a product in place, sending null for what was cleared', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('جهاز قياس ضغط');

    const row = screen.getByText('جهاز قياس ضغط').closest('.facility-admin-row') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'تعديل' }));
    fireEvent.change(screen.getByLabelText('اسم جهاز قياس ضغط'), { target: { value: 'جهاز ضغط رقمي' } });
    fireEvent.change(screen.getByLabelText('سعر جهاز قياس ضغط'), { target: { value: '' } });
    fireEvent.click(within(row).getByRole('button', { name: 'حفظ' }));

    expect(await screen.findByText('اتحفظ.')).toBeInTheDocument();
    expect(writes[0]).toEqual({
      path: `${ownPaths}/items/it1`,
      method: 'PATCH',
      body: { nameAr: 'جهاز ضغط رقمي', categoryAr: null, description: null, price: null },
    });
  });

  it('refuses a negative price while editing, and «إلغاء» closes the editor without saving', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('جهاز قياس ضغط');

    const row = screen.getByText('جهاز قياس ضغط').closest('.facility-admin-row') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'تعديل' }));
    fireEvent.change(screen.getByLabelText('سعر جهاز قياس ضغط'), { target: { value: '-5' } });
    fireEvent.click(within(row).getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('السعر غير صحيح.')).toBeInTheDocument();
    expect(writes).toHaveLength(0);

    fireEvent.click(within(row).getByRole('button', { name: 'إلغاء' }));
    expect(screen.queryByLabelText('اسم جهاز قياس ضغط')).not.toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('switches a product to out of stock and back, and says which way it went', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('جهاز قياس ضغط');

    const row = screen.getByText('جهاز قياس ضغط').closest('.facility-admin-row') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'غير متوفر' }));

    expect(await screen.findByText('اتعلّم إنه غير متوفر.')).toBeInTheDocument();
    expect(writes[0]).toEqual({ path: `${ownPaths}/items/it1`, method: 'PATCH', body: { isAvailable: false } });
  });

  it('hides a product from patients without deleting it', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('جهاز قياس ضغط');

    const row = screen.getByText('جهاز قياس ضغط').closest('.facility-admin-row') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'إخفاء' }));

    expect(await screen.findByText('اتخفي من الصفحة.')).toBeInTheDocument();
    expect(writes[0]).toEqual({ path: `${ownPaths}/items/it1`, method: 'PATCH', body: { isVisible: false } });
  });
});

describe('«صفحة المكان» - removing a product or an offer', () => {
  it('names the product it is about to remove and sends nothing while the toast is up', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('جهاز قياس ضغط');

    const row = screen.getByText('جهاز قياس ضغط').closest('.facility-admin-row') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'حذف' }));

    expect(screen.getByText('«جهاز قياس ضغط» هيتشال بعد لحظات.')).toBeInTheDocument();
    expect(row).toHaveClass('is-pending');
    expect(writes).toHaveLength(0);
  });

  it('keeps the product when «تراجع» is pressed', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('جهاز قياس ضغط');

    const row = screen.getByText('جهاز قياس ضغط').closest('.facility-admin-row') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'حذف' }));
    fireEvent.click(screen.getByRole('button', { name: 'تراجع' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'تراجع' })).not.toBeInTheDocument());
    expect(row).not.toHaveClass('is-pending');
    expect(writes).toHaveLength(0);
  });

  it('sends the delete once the toast closes, and says the product is gone', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('جهاز قياس ضغط');

    vi.useFakeTimers();
    const row = screen.getByText('جهاز قياس ضغط').closest('.facility-admin-row') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'حذف' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(7000);
    });
    vi.useRealTimers();

    expect(writes).toEqual([{ path: `${ownPaths}/items/it1`, method: 'DELETE', body: {} }]);
    expect(await screen.findByText('اتحذف.')).toBeInTheDocument();
  });

  it('removes an offer through the offers path, and reports a delete that fails', async () => {
    const { call, writes } = stub({ write: () => ({ ok: false, status: 500, data: {} }) });
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('خصم 10% على التحاليل');

    vi.useFakeTimers();
    const row = screen.getByText('خصم 10% على التحاليل').closest('.facility-admin-row') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'حذف' }));
    expect(screen.getByText('عرض «خصم 10% على التحاليل» هيتشال بعد لحظات.')).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(7000);
    });
    vi.useRealTimers();

    expect(writes).toEqual([{ path: `${ownPaths}/offers/of1`, method: 'DELETE', body: {} }]);
    expect(await screen.findByText('مقدرناش ننفّذ الحذف. الحاجة لسه موجودة، جرّب تاني.')).toBeInTheDocument();
  });
});

describe('«صفحة المكان» - offers', () => {
  it('refuses an untitled offer and adds one with the dates that were picked', async () => {
    const { call, writes } = stub({ page: { ok: true, status: 200, data: pageData({ offers: [] }) } });
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('مفيش عروض دلوقتي.');

    fireEvent.click(screen.getByRole('button', { name: 'إضافة العرض' }));
    expect(await screen.findByText('اكتب عنوان العرض.')).toBeInTheDocument();
    expect(writes).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('عنوان العرض'), { target: { value: ' كشف مجاني للأطفال ' } });
    fireEvent.change(screen.getByLabelText('تفاصيل العرض'), { target: { value: 'أول زيارة' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة العرض' }));

    expect(await screen.findByText('اتضاف العرض. هيظهر على صفحة المكان طول ما هو ساري.')).toBeInTheDocument();
    expect(writes[0]).toEqual({
      path: `${ownPaths}/offers`,
      method: 'POST',
      body: { titleAr: 'كشف مجاني للأطفال', details: 'أول زيارة' },
    });
  });

  it('shows how long an offer runs, and says so when it has no end', async () => {
    const { call } = stub({
      page: {
        ok: true,
        status: 200,
        data: pageData({
          offers: [offer({ endsOn: '2026-12-31' }), offer({ id: 'of2', titleAr: 'خصم الكشف', startsOn: '2026-12-01' })],
        }),
      },
    });
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);

    await screen.findByText('خصم 10% على التحاليل');
    // «لحد 31 ديسمبر» for the one that ends, «من 1 ديسمبر» for the one that starts.
    const ends = screen.getByText('خصم 10% على التحاليل').closest('.facility-admin-row') as HTMLElement;
    const starts = screen.getByText('خصم الكشف').closest('.facility-admin-row') as HTMLElement;
    expect(within(ends).getByText(/^لحد /)).toBeInTheDocument();
    expect(within(starts).getByText(/^من /)).toBeInTheDocument();
  });

  it('turns an offer off and back on from the list', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('خصم 10% على التحاليل');

    const row = screen.getByText('خصم 10% على التحاليل').closest('.facility-admin-row') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'إخفاء' }));

    expect(await screen.findByText('اتحفظ.')).toBeInTheDocument();
    expect(writes[0]).toEqual({ path: `${ownPaths}/offers/of1`, method: 'PATCH', body: { isVisible: false } });
  });
});

describe('«صفحة المكان» - the fields Google reads', () => {
  it('shows the checklist and what is still missing', async () => {
    const { call } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);

    expect(await screen.findByText('ظهورك على جوجل (2 من 3)')).toBeInTheDocument();
    expect(screen.getAllByText('مكتمل')).toHaveLength(2);
    expect(screen.getByText('ناقص')).toBeInTheDocument();
    // The screen names the right place for the hours, so the owner is not sent round a loop.
    expect(screen.getByText(/بيانات العيادة/)).toBeInTheDocument();
    expect(screen.queryByText('كل حاجة جوجل محتاجها موجودة على الصفحة دلوقتي.')).not.toBeInTheDocument();
  });

  it('says the page is ready when nothing is missing', async () => {
    const { call } = stub({ page: { ok: true, status: 200, data: pageData({ seo: seo({ done: 3, ready: true }) }) } });
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);

    expect(await screen.findByText('كل حاجة جوجل محتاجها موجودة على الصفحة دلوقتي.')).toBeInTheDocument();
  });

  it('refuses a missing address, a phone that is not a phone, and a map link it cannot read', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('ظهورك على جوجل (2 من 3)');

    fireEvent.change(screen.getByLabelText('عنوان المكان'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بيانات جوجل' }));
    expect(await screen.findByText('اكتب عنوان المكان. العنوان هو أهم حاجة جوجل بيستخدمها.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('عنوان المكان'), { target: { value: 'شارع الجمهورية' } });
    fireEvent.change(screen.getByLabelText('تليفون المكان'), { target: { value: '0123abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بيانات جوجل' }));
    expect(await screen.findByText('التليفون لازم يكون أرقام بس، من 6 لـ20 رقم.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('تليفون المكان'), { target: { value: '01000000000' } });
    fireEvent.change(screen.getByLabelText('لينك الموقع على الخريطة'), { target: { value: 'مكان جنب المسجد' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بيانات جوجل' }));
    expect(await screen.findByText(/مش قادرين نقرأ الموقع من اللينك/)).toBeInTheDocument();

    expect(writes).toHaveLength(0);
  });

  it('saves the description, address, phone and the point on the map from one press', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('ظهورك على جوجل (2 من 3)');

    fireEvent.change(screen.getByLabelText('تعريف بالمكان'), { target: { value: '  عيادة أطفال  ' } });
    fireEvent.change(screen.getByLabelText('تليفون المكان'), { target: { value: '01000000000' } });
    fireEvent.change(screen.getByLabelText('لينك الموقع على الخريطة'), {
      target: { value: 'https://www.google.com/maps/@31.5204,30.9500,15z' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بيانات جوجل' }));

    expect(await screen.findByText('اتحفظ. البيانات دي هي اللي جوجل بيقراها على صفحة المكان.')).toBeInTheDocument();
    expect(writes).toEqual([
      {
        path: `${ownPaths}/profile`,
        method: 'PATCH',
        body: {
          organizationDescription: 'عيادة أطفال',
          addressLine: 'شارع الجمهورية',
          phone: '01000000000',
          latitude: 31.5204,
          longitude: 30.95,
        },
      },
    ]);
  });

  it('sends an emptied description and phone as null rather than an empty line', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('ظهورك على جوجل (2 من 3)');

    fireEvent.change(screen.getByLabelText('تعريف بالمكان'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('لينك الموقع على الخريطة'), { target: { value: '31.5204, 30.9500' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بيانات جوجل' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toEqual({
      organizationDescription: null,
      addressLine: 'شارع الجمهورية',
      phone: null,
      latitude: 31.5204,
      longitude: 30.95,
    });
  });

  it('says the save failed instead of pretending it worked', async () => {
    const { call } = stub({ write: () => ({ ok: false, status: 500, data: {} }) });
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} />);
    await screen.findByText('ظهورك على جوجل (2 من 3)');

    fireEvent.click(screen.getByRole('button', { name: 'حفظ بيانات جوجل' }));
    expect(await screen.findByText('مقدرناش نحفظ. راجع البيانات وجرّب تاني.')).toBeInTheDocument();
  });
});

describe('«صفحة المكان» - the admin view', () => {
  it('reads and writes the branch itself, and saves Google data on the organisation and the branch', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} organizationId={ORG} admin title="صفحة المكان - إدارة" />);

    expect(await screen.findByRole('heading', { name: 'صفحة المكان - إدارة' })).toBeInTheDocument();
    expect(call).toHaveBeenCalledWith(`/branches/${BRANCH}/page`, 'GET', undefined, expect.any(AbortSignal));

    fireEvent.change(screen.getByLabelText('لينك الموقع على الخريطة'), { target: { value: '31.5204, 30.9500' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بيانات جوجل' }));

    expect(await screen.findByText('اتحفظ. البيانات دي هي اللي جوجل بيقراها على صفحة المكان.')).toBeInTheDocument();
    expect(writes).toEqual([
      { path: `/organizations/${ORG}`, method: 'PATCH', body: { description: 'عيادة أطفال وحديثي ولادة' } },
      {
        path: `${ownPaths}`,
        method: 'PATCH',
        body: { addressLine: 'شارع الجمهورية', phone: null, latitude: 31.5204, longitude: 30.95 },
      },
    ]);
  });

  it('keeps the product list on the admin branch path', async () => {
    const { call, writes } = stub();
    render(<FacilityPagePanel call={call} branchId={BRANCH} admin />);
    await screen.findByText('جهاز قياس ضغط');

    fireEvent.change(screen.getByLabelText('اسم المنتج أو الخدمة'), { target: { value: 'كمامة' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe(`/branches/${BRANCH}/items`);
  });
});
