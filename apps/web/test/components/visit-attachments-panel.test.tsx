import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import VisitAttachmentsPanel from '../../app/_components/VisitAttachmentsPanel';

// «مرفقات الزيارة» على شاشة العيادة: القاعدة اللي بتحمي الملفات بتظهر على الشاشة كمان — الملف ميتسجلش قبل موافقة
// المريض، والقفل بيرد بكلام مفهوم مش بشاشة فاضية، والحذف بيروح للسيرفر بسبب اختياري.

type Reply = { ok: boolean; status: number; data: Record<string, unknown> };
const call = (replies: Reply[]) => {
  const sent: Array<{ path: string; method: string; body: unknown }> = [];
  const fn = vi.fn(async (path: string, method = 'GET', body?: unknown) => {
    sent.push({ path, method, body });
    return replies.shift() ?? { ok: true, status: 200, data: {} };
  });
  return { fn, sent };
};

const panelWith = (over: Record<string, unknown> = {}) => ({
  enabled: true,
  canFile: true,
  consent: null,
  consentText: { version: 'v1', title: 'موافقة على حفظ مرفقات الزيارة', points: ['العيادة اللي رفعتها هي الوحيدة اللي تشوفها'] },
  maxFiles: 10,
  maxBytes: 2_000_000,
  kinds: [{ key: 'PRESCRIPTION', labelAr: 'روشتة' }],
  items: [],
  ...over,
});

describe('the visit attachments panel', () => {
  it('says the feature is closed instead of showing an empty box', async () => {
    const { fn } = call([
      { ok: false, status: 404, data: { code: 'VISIT_ATTACHMENTS_CLOSED_FOR_CLINIC', message: 'مرفقات الزيارة مش مفتوحة للمكان ده.' } },
    ]);
    render(<VisitAttachmentsPanel call={fn} base="/organizations/o/branches/b/bookings/x/attachments" onClose={() => {}} />);
    expect(await screen.findByText('مرفقات الزيارة مش مفتوحة للمكان ده.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'نزّل' })).toBeNull();
  });

  it('keeps the file input shut until the patient agreement is recorded', async () => {
    const { fn } = call([{ ok: true, status: 200, data: panelWith() }]);
    const { container } = render(<VisitAttachmentsPanel call={fn} base="/base" onClose={() => {}} />);
    await waitFor(() => expect(container.querySelector('input[type=file]')).not.toBeNull());
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    expect(input).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    await waitFor(() => expect(input).toBeEnabled());
  });

  it('does not ask for the agreement again when the visit already has one', async () => {
    const { fn } = call([
      {
        ok: true,
        status: 200,
        data: panelWith({ consent: { version: 'v1', channel: 'STAFF_ATTESTED', acceptedAt: '2026-12-27T09:00:00Z' } }),
      },
    ]);
    const { container } = render(<VisitAttachmentsPanel call={fn} base="/base" onClose={() => {}} />);
    await waitFor(() => expect(container.querySelector('input[type=file]')).not.toBeNull());
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText(/موافقة المريض على الحفظ مسجّلة/)).toBeInTheDocument();
  });

  it('lists the files with their kind and asks the server for the bytes', async () => {
    const { fn, sent } = call([
      {
        ok: true,
        status: 200,
        data: panelWith({
          consent: { version: 'v1', channel: 'PATIENT_PAGE', acceptedAt: '2026-12-27T09:00:00Z' },
          items: [
            {
              id: 'a1',
              kind: 'LAB',
              kindAr: 'تحاليل',
              titleAr: 'صورة دم',
              fileName: 'lab.pdf',
              mimeType: 'application/pdf',
              byteSize: 2048,
              createdAt: '2026-12-27T09:00:00Z',
            },
          ],
        }),
      },
      { ok: true, status: 201, data: { fileName: 'صورة دم.pdf', mimeType: 'application/pdf', data: 'JVBERi0=' } },
    ]);
    (globalThis.URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:test';
    (globalThis.URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {};

    render(<VisitAttachmentsPanel call={fn} base="/base" onClose={() => {}} />);
    expect(await screen.findByText('صورة دم')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'نزّل' }));
    await waitFor(() => expect(sent.some((c) => c.method === 'POST' && c.path === '/base/a1/file')).toBe(true));
  });

  it('removes a file with the reason the clinic typed', async () => {
    const { fn, sent } = call([
      {
        ok: true,
        status: 200,
        data: panelWith({
          consent: { version: 'v1', channel: 'STAFF_ATTESTED', acceptedAt: '2026-12-27T09:00:00Z' },
          items: [
            {
              id: 'a1',
              kind: 'LAB',
              kindAr: 'تحاليل',
              titleAr: null,
              fileName: 'lab.pdf',
              mimeType: 'application/pdf',
              byteSize: 10,
              createdAt: '2026-12-27T09:00:00Z',
            },
          ],
        }),
      },
      { ok: true, status: 200, data: { removed: true } },
      {
        ok: true,
        status: 200,
        data: panelWith({ consent: { version: 'v1', channel: 'STAFF_ATTESTED', acceptedAt: '2026-12-27T09:00:00Z' } }),
      },
    ]);
    render(<VisitAttachmentsPanel call={fn} base="/base" onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'شيل' }));
    fireEvent.change(screen.getByPlaceholderText('سبب الشيل (اختياري)'), { target: { value: 'اترفعت بالغلط' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الشيل' }));
    await waitFor(() => expect(sent.some((c) => c.method === 'DELETE' && c.path === '/base/a1')).toBe(true));
    const remove = sent.find((c) => c.method === 'DELETE');
    expect(remove?.body).toEqual({ reason: 'اترفعت بالغلط' });
  });

  it('stops offering the upload once the visit holds the maximum', async () => {
    const items = Array.from({ length: 10 }, (_, i) => ({
      id: `a${i}`,
      kind: 'OTHER',
      kindAr: 'مستند تاني',
      titleAr: null,
      fileName: `f${i}.pdf`,
      mimeType: 'application/pdf',
      byteSize: 10,
      createdAt: '2026-12-27T09:00:00Z',
    }));
    const { fn } = call([{ ok: true, status: 200, data: panelWith({ items }) }]);
    const { container } = render(<VisitAttachmentsPanel call={fn} base="/base" onClose={() => {}} />);
    expect(await screen.findByText(/الزيارة وصلت الحد الأقصى/)).toBeInTheDocument();
    expect(container.querySelector('input[type=file]')).toBeNull();
  });
});
