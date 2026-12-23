import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AdminInboxPanel from '../../app/_components/AdminInboxPanel';

type Reply = { ok: boolean; status: number; data: unknown };

const row = (over: Record<string, unknown> = {}) => ({
  id: 'm1',
  reference: 'TB-1A2B3C4D',
  kind: 'PARTNER',
  name: 'صيدلية النور',
  phone: '+201111111111',
  city: 'السعادة',
  partnerType: 'PHARMACY',
  topic: null,
  message: 'صيدلية في السعادة وعايزين ننضم',
  status: 'NEW',
  adminNote: null,
  spamScore: 0,
  spamReason: null,
  readAt: null,
  answeredAt: null,
  createdAt: '2026-12-10T16:00:00.000Z',
  ...over,
});

/** A stand-in for the panel's API client: it answers the list, then records every write. */
function panel(reply: (path: string, method?: string, body?: unknown) => Reply) {
  const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
  const call = async (path: string, method = 'GET', body?: unknown): Promise<Reply> => {
    calls.push({ path, method, body });
    return reply(path, method, body);
  };
  return { call, calls };
}

describe('the admin inbox', () => {
  it('shows a partner request with the type and the phone he has to call, so he can sort who to call first', async () => {
    const { call } = panel((path) =>
      path.startsWith('/manage/inbox?') || path === '/manage/inbox'
        ? { ok: true, status: 200, data: { items: [row()], counts: { byStatus: { NEW: 1 }, byKind: { PARTNER: 1 }, new: 1 } } }
        : { ok: true, status: 200, data: {} },
    );
    render(<AdminInboxPanel call={call} />);

    expect(await screen.findByText('صيدلية النور')).toBeInTheDocument();
    expect(screen.getByText(/النوع: صيدلية/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+201111111111' })).toHaveAttribute('href', 'tel:+201111111111');
    expect(screen.getByText('· السعادة')).toBeInTheDocument();
    expect(screen.getByText('صيدلية في السعادة وعايزين ننضم')).toBeInTheDocument();
    expect(screen.getByText(/رقم المتابعة/)).toBeInTheDocument();
  });

  it('opens on every message, and can narrow to what is waiting or to one kind', async () => {
    // Opening on «جديد» showed an empty list above four real messages: once a message is read it leaves that filter, so
    // the inbox looked empty whenever the owner had already looked at everything.
    const { call, calls } = panel((path) =>
      path.includes('/manage/inbox')
        ? {
            ok: true,
            status: 200,
            data: { items: [row()], counts: { byStatus: { NEW: 1, ANSWERED: 2 }, byKind: { PARTNER: 1, CONTACT: 2 }, new: 1 } },
          }
        : { ok: true, status: 200, data: {} },
    );
    render(<AdminInboxPanel call={call} />);

    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(calls[0].path).toBe('/manage/inbox');
    expect(screen.getByText(/3 رسالة، منهم 1 لسه جديد/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('الحالة'), { target: { value: 'NEW' } });
    await waitFor(() => expect(calls.some((c) => c.path === '/manage/inbox?status=NEW')).toBe(true));

    fireEvent.change(screen.getByLabelText('النوع'), { target: { value: 'CONTACT' } });
    await waitFor(() => expect(calls.some((c) => c.path === '/manage/inbox?kind=CONTACT&status=NEW')).toBe(true));
  });

  it('moves a message through the inbox and says so', async () => {
    const { call, calls } = panel((path, method) => {
      if (method === 'POST') return { ok: true, status: 200, data: { id: 'm1', status: 'ANSWERED' } };
      return { ok: true, status: 200, data: { items: [row()], counts: { byStatus: { NEW: 1 }, byKind: { PARTNER: 1 }, new: 1 } } };
    });
    render(<AdminInboxPanel call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: 'تم الرد' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/manage/inbox/m1/status' && c.method === 'POST')).toBe(true));
    expect(calls.find((c) => c.path === '/manage/inbox/m1/status')?.body).toEqual({ status: 'ANSWERED' });
    expect(await screen.findByRole('status')).toHaveTextContent('بقت «تم الرد»');
  });

  it('keeps his own note next to the message', async () => {
    const { call, calls } = panel((path, method) => {
      if (method === 'POST') return { ok: true, status: 200, data: { id: 'm1', adminNote: 'اتصلت، قال هيبعت الأوراق' } };
      return { ok: true, status: 200, data: { items: [row()], counts: { byStatus: { NEW: 1 }, byKind: { PARTNER: 1 }, new: 1 } } };
    });
    render(<AdminInboxPanel call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: 'ملاحظة' }));
    fireEvent.change(screen.getByLabelText('ملاحظتك'), { target: { value: 'اتصلت، قال هيبعت الأوراق' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الملاحظة' }));

    await waitFor(() => expect(calls.some((c) => c.path === '/manage/inbox/m1/note')).toBe(true));
    expect(calls.find((c) => c.path === '/manage/inbox/m1/note')?.body).toEqual({ note: 'اتصلت، قال هيبعت الأوراق' });
  });

  it('shows a message the API flagged as spam with the reason, and offers to put it back in the inbox', async () => {
    const { call } = panel((path) =>
      path.includes('/manage/inbox')
        ? {
            ok: true,
            status: 200,
            data: {
              items: [row({ status: 'SPAM', spamScore: 100, spamReason: 'حقل مخفي ممتلئ' })],
              counts: { byStatus: { SPAM: 1 }, byKind: { PARTNER: 1 }, new: 0 },
            },
          }
        : { ok: true, status: 200, data: {} },
    );
    render(<AdminInboxPanel call={call} />);

    expect(await screen.findByText('اتحسبت سبام: حقل مخفي ممتلئ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'رجّعها للوارد' })).toBeInTheDocument();
  });

  it('archives a message he is done with, without deleting it', async () => {
    const { call, calls } = panel((path, method) =>
      path.includes('/manage/inbox')
        ? { ok: true, status: 200, data: { items: [row()], counts: { byStatus: { NEW: 1 }, byKind: { PARTNER: 1 }, new: 1 } } }
        : { ok: true, status: 200, data: {} },
    );
    render(<AdminInboxPanel call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: 'أرشفها' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/manage/inbox/m1/status')).toBe(true));
    const sent = calls.find((c) => c.path === '/manage/inbox/m1/status');
    expect(sent?.body).toEqual({ status: 'ARCHIVED' });
  });

  it('deletes only after the tracking number is typed, and says what happened', async () => {
    const { call, calls } = panel((path, method) =>
      path.includes('/manage/inbox') && method === 'GET'
        ? { ok: true, status: 200, data: { items: [row()], counts: { byStatus: { NEW: 1 }, byKind: { PARTNER: 1 }, new: 1 } } }
        : path === '/manage/inbox/m1' && method === 'DELETE'
          ? { ok: true, status: 200, data: { deleted: true, reference: 'TB-1A2B3C4D' } }
          : { ok: true, status: 200, data: {} },
    );
    render(<AdminInboxPanel call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: 'حذف' }));
    // Nothing is sent until both the reason and the typed reference are there.
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'صاحب الرسالة طلب حذف بياناته' } });
    fireEvent.change(screen.getByLabelText(/تأكيد الاسم/), { target: { value: 'TB-1A2B3C4D' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
    const sent = calls.find((c) => c.method === 'DELETE');
    expect(sent?.path).toBe('/manage/inbox/m1');
    expect(sent?.body).toEqual({ confirmReference: 'TB-1A2B3C4D', reason: 'صاحب الرسالة طلب حذف بياناته' });
    expect(await screen.findByText('الرسالة TB-1A2B3C4D اتحذفت نهائي.')).toBeInTheDocument();
  });

  it('says there is nothing in the filter instead of showing an empty page', async () => {
    const { call } = panel(() => ({ ok: true, status: 200, data: { items: [], counts: { byStatus: {}, byKind: {}, new: 0 } } }));
    render(<AdminInboxPanel call={call} />);
    expect(await screen.findByText('مفيش رسائل في الفلتر ده.')).toBeInTheDocument();
  });

  it('says the list could not be read instead of pretending the inbox is empty', async () => {
    const { call } = panel(() => ({ ok: false, status: 500, data: {} }));
    render(<AdminInboxPanel call={call} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('مقدرتش أجيب الرسائل');
    expect(screen.queryByText('مفيش رسائل في الفلتر ده.')).toBeNull();
  });
});
