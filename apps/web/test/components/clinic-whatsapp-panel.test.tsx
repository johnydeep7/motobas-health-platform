import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ClinicWhatsappPanel from '../../app/_components/ClinicWhatsappPanel';
import WhatsappTemplatesPanel from '../../app/_components/WhatsappTemplatesPanel';

// «واتساب» في لوحة العيادة: الرقم اللي الأزرار هتفتحه، ومفتاح الظهور، والنصوص الخمسة الجاهزة — والكلام كله بلغة العيادة.

type Reply = { ok: boolean; status: number; data: Record<string, unknown> };
const ok = (data: unknown): Reply => ({ ok: true, status: 200, data: data as Record<string, unknown> });

const profile = {
  organization: { id: 'o1', name: 'عيادة النور', description: null, logoUrl: null },
  branch: {
    id: 'b1',
    name: 'الفرع الرئيسي',
    addressLine: 'شارع الجمهورية',
    phone: '01004419520',
    hours: [{ weekday: 0, opensAt: '10:00', closesAt: '14:00' }],
  },
};

const clinicCall = (over: Record<string, unknown> = {}) => {
  const asks: { path: string; method?: string; body?: unknown }[] = [];
  const call = vi.fn(async (path: string, method?: string, body?: unknown): Promise<Reply> => {
    asks.push({ path, method, body });
    if (path.endsWith('/whatsapp') && method === 'PATCH')
      return ok({
        whatsappNumber: (body as { whatsappNumber: string }).whatsappNumber,
        whatsappEnabled: true,
        resolved: '201001234567',
        phone: '01004419520',
        branchName: 'الفرع الرئيسي',
      });
    if (path.endsWith('/whatsapp'))
      return ok({
        whatsappNumber: null,
        whatsappEnabled: true,
        resolved: '201004419520',
        phone: '01004419520',
        branchName: 'الفرع الرئيسي',
        ...over,
      });
    if (path.endsWith('/profile')) return ok(profile);
    return { ok: false, status: 404, data: {} };
  });
  return { call, asks };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the clinic WhatsApp screen', () => {
  it('shows the number the buttons open, and the five texts filled with the clinic data', async () => {
    const { call } = clinicCall();
    render(<ClinicWhatsappPanel call={call} organizationId="o1" branchId="b1" placeWord="العيادة" />);

    expect(await screen.findByText(/\+201004419520/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'رقم واتساب العيادة' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'نصوص جاهزة تحطها في واتساب المكان' })).toBeInTheDocument();
    for (const label of ['رسالة الترحيب', 'رسالة خارج المواعيد', 'رد سريع', 'تأكيد موعد', 'تذكير قبل الميعاد']) {
      expect(screen.getByRole('heading', { name: label })).toBeInTheDocument();
    }
    // The clinic's own words, not a placeholder: its name, its address and its hours.
    expect(screen.getAllByText(/عيادة النور/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/شارع الجمهورية/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/الأحد/).length).toBeGreaterThan(0);
  });

  it('saves the number and the switch from the same screen', async () => {
    const { call, asks } = clinicCall();
    render(<ClinicWhatsappPanel call={call} organizationId="o1" branchId="b1" />);

    const input = await screen.findByLabelText('رقم الواتساب');
    fireEvent.change(input, { target: { value: '01001234567' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    await waitFor(() => expect(asks.some((a) => a.method === 'PATCH')).toBe(true));
    const patch = asks.find((a) => a.method === 'PATCH');
    expect(patch?.body).toEqual({ whatsappNumber: '01001234567', whatsappEnabled: true });
    expect(await screen.findByText('اتحفظ. الأزرار على الموقع هتظهر بالرقم ده.')).toBeInTheDocument();
  });

  it('refuses a landline before it is sent, and says why in the clinic words', async () => {
    const { call, asks } = clinicCall();
    render(<ClinicWhatsappPanel call={call} organizationId="o1" branchId="b1" />);

    const input = await screen.findByLabelText('رقم الواتساب');
    fireEvent.change(input, { target: { value: '0472721221' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    expect(await screen.findByText(/ده رقم أرضي/)).toBeInTheDocument();
    // Nothing was sent: the button cannot be saved as a dead link.
    expect(asks.some((a) => a.method === 'PATCH')).toBe(false);
  });

  it('shows the server’s own reason when the save is refused there', async () => {
    const { call } = clinicCall();
    const refusing = vi.fn(async (path: string, method?: string): Promise<Reply> => {
      if (method === 'PATCH') return { ok: false, status: 400, data: { message: 'ده رقم أرضي. واتساب بيفتح على أرقام الموبايل بس.' } };
      return call(path, method);
    });
    render(<ClinicWhatsappPanel call={refusing} organizationId="o1" branchId="b1" />);

    fireEvent.change(await screen.findByLabelText('رقم الواتساب'), { target: { value: '01001234567' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));
    expect(await screen.findByText(/ده رقم أرضي/)).toBeInTheDocument();
  });

  it('says plainly that no button shows when there is no number to open', async () => {
    const { call } = clinicCall({ resolved: null, phone: '0472721221' });
    render(<ClinicWhatsappPanel call={call} organizationId="o1" branchId="b1" />);
    expect(await screen.findByText('مفيش رقم مسجّل دلوقتي، فالزرار مش هيظهر على صفحة المكان.')).toBeInTheDocument();
  });
});

describe('the admin WhatsApp templates', () => {
  const settings = {
    templates: {
      clinicIntro: 'أهلاً في {clinic}',
      bookingConfirm: 'تأكيد {reference}',
      deskConfirm: 'أهلاً {name}',
      deskReminder: 'تذكير {reference}',
    },
    defaults: {
      clinicIntro: 'السلام عليكم',
      bookingConfirm: 'تأكيد {reference}',
      deskConfirm: 'أهلاً {name}',
      deskReminder: 'تذكير {reference}',
    },
    messages: [
      {
        key: 'clinicIntro',
        labelAr: 'رسالة المريض للمكان من صفحة العيادة',
        descriptionAr: 'شرح',
        sender: 'patient',
        tokens: [{ token: '{clinic}', labelAr: 'اسم العيادة' }],
        changed: true,
      },
      {
        key: 'bookingConfirm',
        labelAr: 'تأكيد الحجز من المريض للعيادة',
        descriptionAr: 'شرح',
        sender: 'patient',
        tokens: [{ token: '{reference}', labelAr: 'رقم الحجز' }],
        changed: false,
      },
    ],
  };

  it('previews a template with example values and saves what he wrote', async () => {
    const asks: { path: string; method?: string; body?: unknown }[] = [];
    const call = vi.fn(async (path: string, method?: string, body?: unknown): Promise<Reply> => {
      asks.push({ path, method, body });
      if (path.endsWith('/preview')) return ok({ message: 'أهلاً في عيادة د. منى' });
      if (method === 'PATCH') return ok(settings);
      return ok(settings);
    });
    render(<WhatsappTemplatesPanel call={call} />);

    const intro = await screen.findByDisplayValue('أهلاً في {clinic}');
    fireEvent.change(intro, { target: { value: 'مرحبًا في {clinic}' } });
    const previewButtons = screen.getAllByRole('button', { name: 'معاينة' });
    fireEvent.click(previewButtons[0]);
    expect(await screen.findByText('أهلاً في عيادة د. منى')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'احفظ' })[0]);
    await waitFor(() => expect(asks.some((a) => a.method === 'PATCH')).toBe(true));
    expect((asks.find((a) => a.method === 'PATCH')?.body as Record<string, string>).clinicIntro).toBe('مرحبًا في {clinic}');
  });

  it('puts the shipped sentence back with one press', async () => {
    const call = vi.fn(async (): Promise<Reply> => ok(settings));
    render(<WhatsappTemplatesPanel call={call} />);
    await screen.findByDisplayValue('أهلاً في {clinic}');
    fireEvent.click(screen.getAllByRole('button', { name: 'رجّع الافتراضي' })[0]);
    expect(screen.getByDisplayValue('السلام عليكم')).toBeInTheDocument();
  });
});
