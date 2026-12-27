import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import WaitlistForm from '../../app/_components/WaitlistForm';

const calls: { url: string; body: unknown }[] = [];
let reply: { ok: boolean; data?: unknown } = { ok: true, data: { position: 3 } };

beforeEach(() => {
  calls.length = 0;
  reply = { ok: true, data: { position: 3 } };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
      return {
        ok: reply.ok,
        status: reply.ok ? 201 : 400,
        json: async () => reply.data ?? {},
        headers: new Headers({ 'content-type': 'application/json' }),
      } as unknown as Response;
    }),
  );
});

const fill = (name: string, phone: string) => {
  fireEvent.change(screen.getByLabelText('اسمك'), { target: { value: name } });
  fireEvent.change(screen.getByLabelText('رقم موبايلك'), { target: { value: phone } });
};

describe('the waiting list form on a full day', () => {
  it('will not send a name without a phone number', () => {
    render(<WaitlistForm branchServiceId="svc-1" dayKey="2026-12-24" dayLabel="الخميس" consentVersion="2026-12-11" />);
    fireEvent.change(screen.getByLabelText('اسمك'), { target: { value: 'منى' } });
    fireEvent.click(screen.getByRole('button', { name: 'سجّلني في قايمة الانتظار' }));
    expect(screen.getByRole('alert')).toHaveTextContent('اكتب رقم موبايل صحيح');
    expect(calls).toHaveLength(0);
  });

  it('will not sign anyone up before they agree the clinic may call', () => {
    render(<WaitlistForm branchServiceId="svc-1" dayKey="2026-12-24" dayLabel="الخميس" consentVersion="2026-12-11" />);
    fill('منى', '01000000002');
    fireEvent.click(screen.getByRole('button', { name: 'سجّلني في قايمة الانتظار' }));
    expect(screen.getByRole('alert')).toHaveTextContent('لازم توافق');
    expect(calls).toHaveLength(0);
  });

  it('sends the service, the day and the agreed notice version, then says the place in line', async () => {
    render(<WaitlistForm branchServiceId="svc-1" dayKey="2026-12-24" dayLabel="الخميس" consentVersion="2026-12-11" />);
    fill('منى', '٠١٠٠٠٠٠٠٠٠٢');
    fireEvent.click(screen.getByLabelText(/موافق على شروط الحجز/));
    fireEvent.click(screen.getByRole('button', { name: 'سجّلني في قايمة الانتظار' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].url).toContain('/bookings/waitlist');
    expect(calls[0].body).toMatchObject({
      branchServiceId: 'svc-1',
      dayKey: '2026-12-24',
      patientName: 'منى',
      patientPhone: '01000000002',
      consentAccepted: true,
      consentVersion: '2026-12-11',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('إنت رقم 3 في قايمة الانتظار ليوم الخميس');
  });

  it('cannot sign anyone up before the notice it would agree to has loaded', () => {
    render(<WaitlistForm branchServiceId="svc-1" dayKey="2026-12-24" dayLabel="الخميس" />);
    expect(screen.getByRole('button', { name: 'سجّلني في قايمة الانتظار' })).toBeDisabled();
  });

  it('says nothing was saved when the server refuses', async () => {
    reply = { ok: false };
    render(<WaitlistForm branchServiceId="svc-1" dayKey="2026-12-24" dayLabel="الخميس" consentVersion="2026-12-11" />);
    fill('منى', '01000000002');
    fireEvent.click(screen.getByLabelText(/موافق على شروط الحجز/));
    fireEvent.click(screen.getByRole('button', { name: 'سجّلني في قايمة الانتظار' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('مقدرناش نسجلك');
  });
});

describe('the patient own link after joining', () => {
  it('hands out the page where they can take a time that opens, without any notification', async () => {
    reply = { ok: true, data: { position: 2, id: 'entry-1', token: 'tok-1234567890abcdef' } };
    render(<WaitlistForm branchServiceId="svc-1" dayKey="2026-12-24" dayLabel="الخميس" consentVersion="2026-12-11" />);
    fill('منى', '01000000002');
    fireEvent.click(screen.getByLabelText(/موافق على شروط الحجز/));
    fireEvent.click(screen.getByRole('button', { name: 'سجّلني في قايمة الانتظار' }));
    const link = await screen.findByRole('link', { name: 'صفحة دوري في القايمة' });
    expect(link).toHaveAttribute('href', '/waitlist/status?e=entry-1&t=tok-1234567890abcdef');
  });

  it('sends the doctor the patient picked with the rest of the request', async () => {
    reply = { ok: true, data: { position: 1 } };
    render(<WaitlistForm branchServiceId="svc-1" dayKey="2026-12-24" dayLabel="الخميس" consentVersion="2026-12-11" doctorId="doc-9" />);
    fill('منى', '01000000002');
    fireEvent.click(screen.getByLabelText(/موافق على شروط الحجز/));
    fireEvent.click(screen.getByRole('button', { name: 'سجّلني في قايمة الانتظار' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toMatchObject({ doctorId: 'doc-9' });
  });
});
