import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import LabRequestForm from '../../app/_components/LabRequestForm';

/**
 * «اطلب تحليل»: the one thing a laboratory's page can do that a clinic's cannot.
 *
 * The form is tested where the patient meets it, because the three refusals it makes before it sends anything are the
 * ones a person actually runs into: a name he did not write, a number the lab cannot call back, and no test picked.
 * The success is checked by the reference the page shows him — that number is the whole of what he has until the lab
 * calls, and a form that says «تم» without one leaves him with nothing to quote.
 */
const TESTS = [
  { id: 't1', nameAr: 'صورة دم كاملة', price: 120, currency: 'EGP', isAvailable: true, sampleType: 'BLOOD', turnaroundHours: 3 },
  { id: 't2', nameAr: 'هرمونات', price: null, currency: 'EGP', isAvailable: false, sampleType: 'SERUM', turnaroundHours: null },
];

const open = () => {
  render(<LabRequestForm branchId="branch-1" tests={TESTS} labName="معمل النور" />);
  fireEvent.click(screen.getByText('اطلب تحليل'));
};

const typeInto = (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};

describe('the lab request form', () => {
  it('says nothing about sending until the patient asks for a test', () => {
    render(<LabRequestForm branchId="branch-1" tests={TESTS} labName="معمل النور" />);
    expect(screen.getByText('اطلب تحليل')).toBeTruthy();
    expect(screen.queryByText('ابعت الطلب')).toBeNull();
  });

  it('asks for a name before anything is sent', async () => {
    open();
    fireEvent.click(screen.getByText('ابعت الطلب'));
    expect(await screen.findByText('اكتب اسمك.')).toBeTruthy();
  });

  it('asks for the number the lab will call back on', async () => {
    open();
    typeInto('الاسم', 'منى محمد');
    fireEvent.click(screen.getByText('ابعت الطلب'));
    expect(await screen.findByText('اكتب رقم الموبايل عشان المعمل يتواصل معاك.')).toBeTruthy();
  });

  it('asks for at least one test, because a request with none is not a request', async () => {
    open();
    typeInto('الاسم', 'منى محمد');
    typeInto('الموبايل', '01012345678');
    fireEvent.click(screen.getByText('ابعت الطلب'));
    expect(await screen.findByText('اختار التحليل أو التحاليل المطلوبة.')).toBeTruthy();
  });

  it('shows the total the patient will pay at the lab, and says so instead of zero when a price is missing', () => {
    open();
    fireEvent.click(screen.getByLabelText(/صورة دم كاملة/));
    expect(screen.getByText(/الإجمالي:/)).toBeTruthy();
    expect(screen.getByText(/بتدفع في المعمل/)).toBeTruthy();

    fireEvent.click(screen.getByLabelText(/هرمونات/));
    expect(screen.getByText('السعر عند المعمل.')).toBeTruthy();
  });

  it('tells the patient the sample and how long the result takes, and marks a test the lab does not have', () => {
    open();
    // The sample sits on the test's own line next to its price, and the line says how long the result takes.
    expect(screen.getAllByText(/دم/).length).toBeGreaterThan(0);
    expect(screen.getByText(/خلال ٣ ساعات/)).toBeTruthy();
    // A test the lab cannot do today says so rather than letting the patient pick it and be turned away at the door.
    expect(screen.getByText(/مش متاح دلوقتي/)).toBeTruthy();
    // And a test with no stated turnaround says that, instead of promising «خلال ٠ ساعة».
    expect(screen.getByText(/مدة النتيجة مش مسجّلة/)).toBeTruthy();
  });

  it('sends the request and gives the patient the number to quote', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ reference: 'LAB-1A2B3C4D' }) });
    vi.stubGlobal('fetch', fetchMock);

    open();
    typeInto('الاسم', 'منى محمد');
    typeInto('الموبايل', '01012345678');
    typeInto('ملاحظات (اختياري)', 'صايمة');
    fireEvent.click(screen.getByLabelText(/صورة دم كاملة/));
    fireEvent.click(screen.getByText('ابعت الطلب'));

    expect(await screen.findByText('LAB-1A2B3C4D')).toBeTruthy();
    expect(screen.getByText(/وصل طلبك لـمعمل النور/)).toBeTruthy();

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/public/lab-requests');
    expect(JSON.parse(String(init.body))).toEqual({
      branchId: 'branch-1',
      patientName: 'منى محمد',
      patientPhone: '01012345678',
      itemIds: ['t1'],
      note: 'صايمة',
    });
  });

  it('shows the refusal the lab’s own server wrote, not a generic one', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ messageAr: 'الفرع ده مقفول دلوقتي.' }) }));

    open();
    typeInto('الاسم', 'منى محمد');
    typeInto('الموبايل', '01012345678');
    fireEvent.click(screen.getByLabelText(/صورة دم كاملة/));
    fireEvent.click(screen.getByText('ابعت الطلب'));

    expect(await screen.findByText('الفرع ده مقفول دلوقتي.')).toBeTruthy();
  });

  it('says the connection failed rather than pretending the request went through', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

    open();
    typeInto('الاسم', 'منى محمد');
    typeInto('الموبايل', '01012345678');
    fireEvent.click(screen.getByLabelText(/صورة دم كاملة/));
    fireEvent.click(screen.getByText('ابعت الطلب'));

    expect(await screen.findByText('مفيش اتصال بالإنترنت. جرّب تاني.')).toBeTruthy();
  });

  it('closes again when the patient changes his mind', async () => {
    open();
    fireEvent.click(screen.getByText('إلغاء'));
    await waitFor(() => expect(screen.queryByText('ابعت الطلب')).toBeNull());
    expect(screen.getByText('اطلب تحليل')).toBeTruthy();
  });
});
