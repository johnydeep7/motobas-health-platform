import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PatientVisitAttachments from '../../app/_components/PatientVisitAttachments';
import { mockFetch } from '../helpers/fetch';

// «مرفقات الزيارة» على صفحة المريض: كل قراءة وكل موافقة بتروح برقم الحجز ورمز الإدارة اللي الصفحة خدتهم already،
// والقفل بيخلي البلوك ما يظهرش خالص بدل ما يقول للمريض إن فيه حاجة اتكسرت.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const item = {
  id: 'a1',
  kindAr: 'روشتة',
  titleAr: 'روشتة أكتوبر',
  fileName: 'rx.pdf',
  mimeType: 'application/pdf',
  byteSize: 4096,
  createdAt: '2026-12-27T09:00:00Z',
};

const answer = (over: Record<string, unknown> = {}) => ({
  enabled: true,
  consent: null,
  consentText: { title: 'موافقة على حفظ مرفقات الزيارة', points: ['العيادة اللي رفعتها هي الوحيدة اللي تشوفها'] },
  items: [],
  ...over,
});

describe('the patient side of visit attachments', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('draws nothing at all when the clinic has the feature closed', async () => {
    mockFetch(() => ({ status: 404, body: { code: 'VISIT_ATTACHMENTS_CLOSED_FOR_CLINIC' } }));
    const { container } = render(<PatientVisitAttachments reference="REF1" token="t" />);
    await waitFor(() => expect(container.querySelector('.patient-attachments')).toBeNull());
  });

  it('lists the visit files the patient owns', async () => {
    mockFetch(() => ({
      body: answer({ items: [item], consent: { version: 'v1', channel: 'STAFF_ATTESTED', acceptedAt: '2026-12-27T09:00:00Z' } }),
    }));
    render(<PatientVisitAttachments reference="REF1" token="t" />);
    expect(await screen.findByText('روشتة أكتوبر')).toBeInTheDocument();
    expect(screen.getByText(/موافقتك على حفظ المرفقات مسجّلة/)).toBeInTheDocument();
  });

  it('records the agreement on the patient own page when there is none', async () => {
    const { calls } = mockFetch((url, init) => {
      if (init?.method === 'POST' && url.endsWith('/consent')) return { body: { ok: true } };
      return { body: answer() };
    });
    render(<PatientVisitAttachments reference="REF1" token="t" />);
    fireEvent.click(await screen.findByRole('button', { name: 'أوافق على حفظ المرفقات' }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/consent') && c.init?.method === 'POST')).toBe(true));
    const post = calls.find((c) => c.url.endsWith('/consent'));
    expect(JSON.parse(String(post?.init?.body))).toEqual({ publicReference: 'REF1', manageToken: 't' });
  });

  it('takes the agreement back, which is what deletes the files', async () => {
    const { calls } = mockFetch((url, init) => {
      if (init?.method === 'POST' && url.endsWith('/withdraw')) return { body: { ok: true, removed: 2 } };
      return { body: answer({ consent: { version: 'v1', channel: 'PATIENT_PAGE', acceptedAt: '2026-12-27T09:00:00Z' }, items: [item] }) };
    });
    render(<PatientVisitAttachments reference="REF1" token="t" />);
    fireEvent.click(await screen.findByRole('button', { name: 'اسحب الموافقة' }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/withdraw'))).toBe(true));
  });

  it('asks the server for the bytes instead of following a link', async () => {
    const { calls } = mockFetch((url, init) => {
      if (init?.method === 'POST' && url.endsWith('/file'))
        return { body: { fileName: 'روشتة.pdf', mimeType: 'application/pdf', data: 'JVBERi0=' } };
      return { body: answer({ items: [item], consent: { version: 'v1', channel: 'STAFF_ATTESTED', acceptedAt: '2026-12-27T09:00:00Z' } }) };
    });
    (globalThis.URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:test';
    (globalThis.URL as unknown as { revokeObjectURL: () => void }).revokeObjectURL = () => {};
    render(<PatientVisitAttachments reference="REF1" token="t" />);
    fireEvent.click(await screen.findByRole('button', { name: 'نزّل' }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/file'))).toBe(true));
    expect(calls.some((c) => c.url.startsWith('blob:'))).toBe(false);
  });

  it('says so when the server refuses the download', async () => {
    mockFetch((url, init) => {
      if (init?.method === 'POST' && url.endsWith('/file')) return { status: 404, body: { message: 'المرفق مش موجود.' } };
      return { body: answer({ items: [item], consent: { version: 'v1', channel: 'STAFF_ATTESTED', acceptedAt: '2026-12-27T09:00:00Z' } }) };
    });
    render(<PatientVisitAttachments reference="REF1" token="t" />);
    fireEvent.click(await screen.findByRole('button', { name: 'نزّل' }));
    expect(await screen.findByText('المرفق مش موجود.')).toBeInTheDocument();
  });
});
