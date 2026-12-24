import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AdminPaymentsDirectory from '../../app/_components/AdminPaymentsDirectory';

// «الدفع والأماكن»: where each clinic's online money goes, and the queue of places found in public sources waiting for
// a decision. Admin only. The panel talks to the platform through the `call` it is given, so a test answers it and reads
// exactly what it sent.

type Reply = { ok: boolean; status: number; data: unknown };

const org = (over: Record<string, unknown> = {}) => ({
  id: 'o1',
  name: 'عيادة النور',
  destination: 'CLINIC',
  hasOwnAccount: true,
  ...over,
});

const destination = (over: Record<string, unknown> = {}) => ({
  platformAccountAvailable: true,
  organizations: [org()],
  ...over,
});

const listing = (over: Record<string, unknown> = {}) => ({
  id: 'l1',
  nameAr: 'صيدلية الشفا',
  kind: 'PHARMACY',
  specialtyAr: 'صيدلية',
  villageNameAr: 'مطوبس',
  addressText: 'شارع الجمهورية',
  phone: '01000000000',
  notes: null,
  fieldStatus: { existence: 'CORROBORATED', addressText: 'SINGLE', phone: 'MISSING' },
  conflicts: [],
  verificationStatus: 'UNVERIFIED',
  sources: [{ url: 'https://example.test/a', tier: 'OFFICIAL' }],
  ...over,
});

function stub(opts: { dest?: Reply; listings?: Reply; write?: (path: string, method: string, body: unknown) => Reply | undefined } = {}) {
  const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
  const call = vi.fn(async (path: string, method = 'GET', body?: unknown): Promise<Reply> => {
    if (method === 'GET') {
      if (path.startsWith('/payment-destinations')) return opts.dest ?? { ok: true, status: 200, data: destination() };
      return (
        opts.listings ?? {
          ok: true,
          status: 200,
          data: { items: [listing()], countsBySpecialty: { صيدلية: { UNVERIFIED: 1, VERIFIED: 0 } } },
        }
      );
    }
    writes.push({ path, method, body: (body ?? {}) as Record<string, unknown> });
    return opts.write?.(path, method, body) ?? { ok: true, status: 200, data: {} };
  });
  return { call, writes };
}

describe('«الدفع والأماكن» - where the money goes', () => {
  it('shows each clinic’s destination and whether its own account is linked', async () => {
    const { call } = stub();
    render(<AdminPaymentsDirectory call={call} />);

    expect(await screen.findByRole('heading', { name: 'عيادة النور' })).toBeInTheDocument();
    expect(screen.getByText('حساب العيادة')).toBeInTheDocument();
    expect(screen.getByText(/حساب العيادة متربط/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تحويل لحساب المنصة' })).toBeInTheDocument();
    expect(call).toHaveBeenCalledWith('/payment-destinations');
  });

  it('will not offer the platform account when the platform has none, and says so', async () => {
    const { call } = stub({ dest: { ok: true, status: 200, data: destination({ platformAccountAvailable: false }) } });
    render(<AdminPaymentsDirectory call={call} />);

    expect(await screen.findByRole('button', { name: 'تحويل لحساب المنصة' })).toBeDisabled();
    expect(screen.getByText(/حساب ميعاد مش متضبط/)).toBeInTheDocument();
  });

  it('says there are no verified clinics rather than showing an empty list', async () => {
    const { call } = stub({ dest: { ok: true, status: 200, data: destination({ organizations: [] }) } });
    render(<AdminPaymentsDirectory call={call} />);

    expect(await screen.findByText('مفيش عيادات موثقة.')).toBeInTheDocument();
  });

  it('asks before moving a clinic’s money, naming the clinic and what it means', async () => {
    const { call, writes } = stub();
    render(<AdminPaymentsDirectory call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: 'تحويل لحساب المنصة' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('تحويل فلوس العيادة لحساب المنصة؟')).toBeInTheDocument();
    expect(within(dialog).getByText(/فلوس عيادة النور هتتحول لحساب ميعاد/)).toBeInTheDocument();
    // Nothing has moved yet.
    expect(writes).toHaveLength(0);
  });

  it('moves it only when the answer is yes, then says what the clinic has to do next', async () => {
    const { call, writes } = stub();
    render(<AdminPaymentsDirectory call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: 'تحويل لحساب المنصة' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، حوّلها' }));

    expect(await screen.findByText('تم التحويل. العيادة لازم تفعّل الدفع على الخدمات تاني.')).toBeInTheDocument();
    expect(writes[0]).toEqual({ path: '/organizations/o1/payment-destination', method: 'PUT', body: { destination: 'PLATFORM' } });
  });

  it('leaves the money where it is when the question is cancelled', async () => {
    const { call, writes } = stub();
    render(<AdminPaymentsDirectory call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: 'تحويل لحساب المنصة' }));
    fireEvent.click(await screen.findByRole('button', { name: 'إلغاء' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(writes).toHaveLength(0);
  });

  it('moves it back to the clinic without a question, because that is the safe direction', async () => {
    const { call, writes } = stub({
      dest: { ok: true, status: 200, data: destination({ organizations: [org({ destination: 'PLATFORM' })] }) },
    });
    render(<AdminPaymentsDirectory call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: 'رجوع لحساب العيادة' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toEqual({ path: '/organizations/o1/payment-destination', method: 'PUT', body: { destination: 'CLINIC' } });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('says the platform account is not set up when the server answers 400', async () => {
    const { call } = stub({ write: () => ({ ok: false, status: 400, data: {} }) });
    render(<AdminPaymentsDirectory call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: 'تحويل لحساب المنصة' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، حوّلها' }));

    expect(await screen.findByText('حساب ميعاد مش متضبط.')).toBeInTheDocument();
  });

  it('says the operation failed when the server refuses for any other reason', async () => {
    const { call } = stub({ write: () => ({ ok: false, status: 500, data: {} }) });
    render(<AdminPaymentsDirectory call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: 'تحويل لحساب المنصة' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، حوّلها' }));

    expect(await screen.findByText('العملية فشلت.')).toBeInTheDocument();
  });
});

describe('«الدفع والأماكن» - the queue of places', () => {
  it('reads the queue for the status chosen, and says it again when the status changes', async () => {
    const { call } = stub();
    render(<AdminPaymentsDirectory call={call} />);
    await screen.findByRole('heading', { name: 'عيادة النور' });

    fireEvent.click(screen.getByRole('button', { name: 'أماكن (غير مؤكد)' }));

    expect(await screen.findByRole('heading', { name: /صيدلية الشفا/ })).toBeInTheDocument();
    expect(call).toHaveBeenCalledWith('/directory-listings?status=UNVERIFIED');
    expect(screen.getByText(/صيدلية: 1 غير مؤكد \/ 0 مؤكد/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('الحالة'), { target: { value: 'VERIFIED' } });
    await waitFor(() => expect(call).toHaveBeenCalledWith('/directory-listings?status=VERIFIED'));
  });

  it('shows where the place is, how sure the sources are, its conflicts, its notes and its sources', async () => {
    const { call } = stub({
      listings: {
        ok: true,
        status: 200,
        data: {
          items: [
            listing({
              notes: 'الرقم قديم',
              conflicts: [{ field: 'phone', note: 'رقمين مختلفين' }],
              sources: [
                { url: 'https://example.test/a', tier: 'OFFICIAL' },
                { url: 'https://example.test/b', tier: 'DIRECTORY' },
              ],
            }),
          ],
          countsBySpecialty: {},
        },
      },
    });
    render(<AdminPaymentsDirectory call={call} />);
    await screen.findByRole('heading', { name: 'عيادة النور' });
    fireEvent.click(screen.getByRole('button', { name: 'أماكن (غير مؤكد)' }));

    const card = (await screen.findByRole('heading', { name: /صيدلية الشفا/ })).closest('article') as HTMLElement;
    expect(card).toHaveTextContent('مطوبس · شارع الجمهورية · 01000000000');
    // Each field in words, not as the API's enum.
    expect(card).toHaveTextContent('درجة التأكد: وجود مؤكد من مصدرين · عنوان مصدر واحد · تليفون ناقص');
    expect(card).toHaveTextContent('تعارض (phone): رقمين مختلفين');
    expect(card).toHaveTextContent('ملحوظة: الرقم قديم');
    expect(within(card).getAllByRole('link')).toHaveLength(2);
  });

  it('refuses a decision with no reason, and sends nothing', async () => {
    const { call, writes } = stub();
    render(<AdminPaymentsDirectory call={call} />);
    await screen.findByRole('heading', { name: 'عيادة النور' });
    fireEvent.click(screen.getByRole('button', { name: 'أماكن (غير مؤكد)' }));

    fireEvent.click(await screen.findByRole('button', { name: 'توثيق (يظهر للجمهور)' }));

    expect(await screen.findByText('اكتب سبب القرار (مثلا: اتأكدت بالتليفون مع صاحب المكان).')).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('verifies a place with the reason typed, and says it is public now', async () => {
    const { call, writes } = stub();
    render(<AdminPaymentsDirectory call={call} />);
    await screen.findByRole('heading', { name: 'عيادة النور' });
    fireEvent.click(screen.getByRole('button', { name: 'أماكن (غير مؤكد)' }));

    fireEvent.change(await screen.findByLabelText('سبب القرار'), { target: { value: '  اتأكدت بالتليفون  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'توثيق (يظهر للجمهور)' }));

    expect(await screen.findByText('تم التوثيق وبقى ظاهر للجمهور.')).toBeInTheDocument();
    expect(writes[0]).toEqual({
      path: '/directory-listings/l1/review',
      method: 'POST',
      body: { decision: 'VERIFIED', reason: 'اتأكدت بالتليفون' },
    });
  });

  it('rejects a place with a reason, and hides the door that would repeat the same decision', async () => {
    const { call, writes } = stub({
      listings: {
        ok: true,
        status: 200,
        data: { items: [listing({ verificationStatus: 'REJECTED' })], countsBySpecialty: {} },
      },
    });
    render(<AdminPaymentsDirectory call={call} />);
    await screen.findByRole('heading', { name: 'عيادة النور' });
    fireEvent.click(screen.getByRole('button', { name: 'أماكن (غير مؤكد)' }));

    const card = (await screen.findByRole('heading', { name: /صيدلية الشفا/ })).closest('article') as HTMLElement;
    // Already rejected: no second «رفض», but it can still be verified.
    expect(within(card).queryByRole('button', { name: 'رفض' })).not.toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'توثيق (يظهر للجمهور)' })).toBeInTheDocument();

    fireEvent.change(within(card).getByLabelText('سبب القرار'), { target: { value: 'المكان اتقفل' } });
    fireEvent.click(within(card).getByRole('button', { name: 'توثيق (يظهر للجمهور)' }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toEqual({ decision: 'VERIFIED', reason: 'المكان اتقفل' });
  });

  it('says a decision failed instead of moving the place out of the queue', async () => {
    const { call } = stub({ write: () => ({ ok: false, status: 500, data: {} }) });
    render(<AdminPaymentsDirectory call={call} />);
    await screen.findByRole('heading', { name: 'عيادة النور' });
    fireEvent.click(screen.getByRole('button', { name: 'أماكن (غير مؤكد)' }));

    fireEvent.change(await screen.findByLabelText('سبب القرار'), { target: { value: 'اتأكدت بالتليفون' } });
    fireEvent.click(screen.getByRole('button', { name: 'رفض' }));

    expect(await screen.findByText('العملية فشلت.')).toBeInTheDocument();
  });
});
