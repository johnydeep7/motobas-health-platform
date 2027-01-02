import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PrescriptionPanel from '../../app/_components/PrescriptionPanel';

// «الروشتة الإلكترونية»: the doctor's own screen. It reads the visit's prescription, writes it whole, and stays out of
// the way when the clinic has not opened the switch.

type Reply = { ok: boolean; status: number; data: unknown };

const view = (over: Record<string, unknown> = {}) => ({
  bookingId: 'b1',
  patientName: 'منى حسن',
  editable: true,
  prescription: null,
  ...over,
});

const saved = {
  id: 'rx1',
  diagnosis: 'التهاب حلق',
  notes: 'مافيش مضاد قبل الأكل',
  createdAt: '2027-01-01T10:00:00.000Z',
  updatedAt: '2027-01-01T10:00:00.000Z',
  items: [
    { id: 'i1', name: 'أوجمنتين', dose: 'قرص', duration: '٧ أيام', instructions: 'بعد الأكل', dispensed: true },
    { id: 'i2', name: 'بنادول', dose: null, duration: null, instructions: null, dispensed: false },
  ],
};

function stub(replies: { read?: Reply; write?: Reply }) {
  const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
  const call = vi.fn(async (path: string, method = 'GET', body?: unknown) => {
    if (method === 'GET') return replies.read ?? { ok: true, status: 200, data: view() };
    writes.push({ path, method, body: (body ?? {}) as Record<string, unknown> });
    return replies.write ?? { ok: true, status: 200, data: view({ prescription: saved }) };
  });
  return { call, writes };
}

describe('«الروشتة» - the doctor writes it', () => {
  it('stays off the screen when the clinic has not opened the switch', async () => {
    const { call } = stub({ read: { ok: false, status: 404, data: { code: 'PRESCRIPTIONS_CLOSED' } } });
    const { container } = render(<PrescriptionPanel bookingId="b1" call={call} />);
    await waitFor(() => expect(call).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('says why it could not be read, instead of showing an empty form', async () => {
    const { call } = stub({ read: { ok: false, status: 500, data: { message: 'boom' } } });
    const { container } = render(<PrescriptionPanel bookingId="b1" call={call} />);
    await waitFor(() => expect(container.querySelector('.err')?.textContent?.length ?? 0).toBeGreaterThan(0));
    expect(screen.queryByLabelText('اسم الدوا 1')).toBeNull();
  });

  it('writes the diagnosis and the lines, adds and removes a line, and sends the whole prescription', async () => {
    const { call, writes } = stub({});
    const onSaved = vi.fn();
    render(<PrescriptionPanel bookingId="b1" call={call} onSaved={onSaved} />);

    const name = await screen.findByLabelText('اسم الدوا 1');
    fireEvent.change(name, { target: { value: 'أوجمنتين' } });
    fireEvent.change(screen.getByLabelText('الجرعة 1'), { target: { value: 'قرص كل ١٢ ساعة' } });
    fireEvent.change(screen.getByLabelText('المدة 1'), { target: { value: '٧ أيام' } });
    fireEvent.change(screen.getByLabelText('تعليمات 1'), { target: { value: 'بعد الأكل' } });

    // A second line, then a third that is removed again: the empty one is not sent.
    fireEvent.click(screen.getByText('+ دوا'));
    fireEvent.change(screen.getByLabelText('اسم الدوا 2'), { target: { value: 'بنادول' } });
    fireEvent.click(screen.getByText('+ دوا'));
    fireEvent.click(screen.getByLabelText('امسح الدوا 3'));

    fireEvent.change(screen.getByPlaceholderText(/اكتب التشخيص/), { target: { value: 'التهاب حلق' } });
    fireEvent.click(screen.getByText('احفظ الروشتة'));

    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].path).toBe('/doctor-me/bookings/b1/prescription');
    expect(writes[0].method).toBe('PUT');
    expect(writes[0].body).toEqual({
      diagnosisAr: 'التهاب حلق',
      notesAr: '',
      items: [
        { nameAr: 'أوجمنتين', doseAr: 'قرص كل ١٢ ساعة', durationAr: '٧ أيام', instructionsAr: 'بعد الأكل' },
        { nameAr: 'بنادول', doseAr: null, durationAr: null, instructionsAr: null },
      ],
    });
    expect(await screen.findByText('الروشتة اتحفظت، والمريض بيشوفها في حسابه.')).toBeInTheDocument();
    expect(onSaved).toHaveBeenCalled();
  });

  it('keeps the one empty line when the doctor clears the only row', async () => {
    const { call } = stub({});
    render(<PrescriptionPanel bookingId="b1" call={call} />);
    await screen.findByLabelText('اسم الدوا 1');
    fireEvent.change(screen.getByLabelText('اسم الدوا 1'), { target: { value: 'بنادول' } });
    fireEvent.click(screen.getByLabelText('امسح الدوا 1'));
    expect(screen.getByLabelText('اسم الدوا 1')).toHaveValue('');
    expect(screen.queryByLabelText('اسم الدوا 2')).toBeNull();
  });

  it('says the save failed, and leaves what the doctor typed on the screen', async () => {
    const { call } = stub({ write: { ok: false, status: 500, data: { message: 'boom' } } });
    const { container } = render(<PrescriptionPanel bookingId="b1" call={call} />);
    fireEvent.change(await screen.findByLabelText('اسم الدوا 1'), { target: { value: 'بنادول' } });
    fireEvent.click(screen.getByText('احفظ الروشتة'));
    await waitFor(() => expect(container.querySelector('.err')?.textContent?.length ?? 0).toBeGreaterThan(0));
    expect(screen.getByLabelText('اسم الدوا 1')).toHaveValue('بنادول');
  });
});

describe('«الروشتة» - read only', () => {
  it('reads the prescription back, names the doctor line and marks what was handed over', async () => {
    const { call } = stub({
      read: { ok: true, status: 200, data: view({ editable: false, prescription: saved }) },
    });
    render(<PrescriptionPanel bookingId="b1" call={call} />);
    expect(await screen.findByText(/التشخيص: التهاب حلق/)).toBeInTheDocument();
    expect(screen.getByText(/أوجمنتين · قرص · ٧ أيام · بعد الأكل · اترف/)).toBeInTheDocument();
    expect(screen.getByText('بنادول')).toBeInTheDocument();
    expect(screen.getByText(/مافيش مضاد قبل الأكل/)).toBeInTheDocument();
    expect(screen.getByText(/الزيارة دي لسه مفتوحة/)).toBeInTheDocument();
    expect(screen.queryByLabelText('اسم الدوا 1')).toBeNull();
  });

  it('says there is no prescription yet on a finished visit', async () => {
    const { call } = stub({ read: { ok: true, status: 200, data: view({ editable: true }) } });
    render(<PrescriptionPanel bookingId="b1" call={call} />);
    expect(await screen.findByLabelText('اسم الدوا 1')).toBeInTheDocument();
  });
});

describe('«كود الصيدلي» in the doctor screen', () => {
  it('sends the chosen duration with the save, and shows the code and its end time once it exists', async () => {
    const token = 'a'.repeat(32);
    const { call, writes } = stub({
      write: {
        ok: true,
        status: 200,
        data: view({ prescription: saved, share: { token, expiresAt: '2027-01-05T10:00:00.000Z' } }),
      },
    });
    render(<PrescriptionPanel bookingId="b1" call={call} />);
    fireEvent.change(await screen.findByLabelText('اسم الدوا 1'), { target: { value: 'أوجمنتين' } });
    fireEvent.change(screen.getByLabelText('كود الصيدلي — لمدة قد إيه؟'), { target: { value: '3' } });
    fireEvent.click(screen.getByText('احفظ الروشتة'));

    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].body.shareDays).toBe(3);
    expect(await screen.findByText(/كود الصيدلي شغال لحد/)).toBeInTheDocument();
    expect(screen.getByText(token)).toBeInTheDocument();
  });

  it('leaves the code as it is when the doctor did not choose a duration', async () => {
    const { call, writes } = stub({});
    render(<PrescriptionPanel bookingId="b1" call={call} />);
    fireEvent.change(await screen.findByLabelText('اسم الدوا 1'), { target: { value: 'بنادول' } });
    fireEvent.click(screen.getByText('احفظ الروشتة'));
    await waitFor(() => expect(writes.length).toBe(1));
    expect('shareDays' in writes[0].body).toBe(false);
  });
});
