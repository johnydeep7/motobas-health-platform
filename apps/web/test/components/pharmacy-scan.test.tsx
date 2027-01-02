import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PharmacyScanPage from '../../app/pharmacy/scan/page';

// «الصيدلي»: the pharmacist's screen, opened with the code alone. It reads the prescription, marks a medicine handed
// over, and says plainly when the code is expired or unknown.

const view = (over: Record<string, unknown> = {}) => ({
  firstName: 'منى',
  doctorName: 'أحمد سمير',
  expiresAt: '2027-01-03T10:00:00.000Z',
  items: [
    { id: 'i1', name: 'أوجمنتين', dose: 'قرص', duration: '٧ أيام', instructions: 'بعد الأكل', dispensed: false },
    { id: 'i2', name: 'بنادول', dose: null, duration: null, instructions: null, dispensed: true },
  ],
  ...over,
});

function stub(handlers: {
  read?: () => { ok: boolean; status: number; data: unknown };
  write?: () => { ok: boolean; status: number; data: unknown };
}) {
  const calls: Array<{ path: string; method: string; body: unknown }> = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ path: String(url), method, body: init?.body ? JSON.parse(String(init.body)) : null });
    const r = method === 'GET' ? handlers.read?.() : handlers.write?.();
    const reply = r ?? { ok: true, status: 200, data: view() };
    return {
      ok: reply.ok,
      status: reply.status,
      json: async () => reply.data,
      headers: new Headers(),
    } as unknown as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls };
}

describe('«الصيدلي» - the scan screen', () => {
  it('opens the prescription from the code, names the patient by first name only, and marks a medicine handed over', async () => {
    const { calls } = stub({
      read: () => ({ ok: true, status: 200, data: view() }),
      write: () => ({
        ok: true,
        status: 200,
        data: view({
          items: [
            { id: 'i1', name: 'أوجمنتين', dose: 'قرص', duration: '٧ أيام', instructions: 'بعد الأكل', dispensed: true },
            { id: 'i2', name: 'بنادول', dose: null, duration: null, instructions: null, dispensed: true },
          ],
        }),
      }),
    });
    render(<PharmacyScanPage />);
    fireEvent.change(screen.getByLabelText('كود الروشتة'), { target: { value: 'a'.repeat(32) } });
    fireEvent.click(screen.getByText('افتح الروشتة'));

    expect(await screen.findByText('منى')).toBeInTheDocument();
    expect(screen.getByText(/د\. أحمد سمير/)).toBeInTheDocument();
    expect(screen.getAllByText(/أوجمنتين/).length).toBeGreaterThan(0);
    expect(screen.getByText(/✓ اتصرفت/)).toBeInTheDocument();

    fireEvent.click(screen.getByText('اتصرفت'));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true));
    const write = calls.find((c) => c.method === 'POST')!;
    expect(write.path).toContain(`/pharmacy/prescriptions/${'a'.repeat(32)}/dispense`);
    expect(write.body).toEqual({ itemId: 'i1' });
    expect(await screen.findAllByText(/✓ اتصرفت/)).toHaveLength(2);
  });

  it('says the code expired, and says when there is no prescription with that code', async () => {
    stub({ read: () => ({ ok: false, status: 410, data: { code: 'PRESCRIPTION_LINK_EXPIRED' } }) });
    const { unmount } = render(<PharmacyScanPage />);
    fireEvent.change(screen.getByLabelText('كود الروشتة'), { target: { value: 'b'.repeat(32) } });
    fireEvent.click(screen.getByText('افتح الروشتة'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/انتهت صلاحيته/);
    unmount();

    stub({ read: () => ({ ok: false, status: 404, data: { code: 'PRESCRIPTION_NOT_FOUND' } }) });
    render(<PharmacyScanPage />);
    fireEvent.change(screen.getByLabelText('كود الروشتة'), { target: { value: 'c'.repeat(32) } });
    fireEvent.click(screen.getByText('افتح الروشتة'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/مفيش روشتة/);
  });
});
