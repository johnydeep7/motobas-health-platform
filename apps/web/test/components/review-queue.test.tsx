import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ReviewQueuePanel from '../../app/_components/ReviewQueuePanel';
import ClinicProfilePanel from '../../app/_components/ClinicProfilePanel';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const row = {
  id: 'sub-1',
  status: 'PENDING',
  payload: {
    organization: { name: 'عيادة النور الجديدة' },
    branch: { addressLine: 'شارع الجمهورية ١٢', phone: '01000000009' },
    services: [{ id: 's1', nameAr: 'كشف أطفال', price: 200, durationMinutes: 30 }],
  },
  adminPayload: null,
  note: 'المواعيد اتغيرت',
  decisionReason: null,
  createdAt: '2026-12-12T00:00:00.000Z',
  decidedAt: null,
  organization: { name: 'عيادة النور', type: 'CLINIC' },
  branch: { name: 'الفرع', addressLine: 'شارع قديم' },
  live: {
    organization: { name: 'عيادة النور', type: 'CLINIC', description: null, logoUrl: null },
    branch: { name: 'الفرع', addressLine: 'شارع قديم', phone: null, directions: null, latitude: null, longitude: null, hours: [] },
    services: [],
  },
};

describe("the owner's review queue", () => {
  it('shows what patients see today beside what the facility asked for, and publishes only on approval', async () => {
    const calls: Array<{ url: string; method?: string; body?: unknown }> = [];
    mockFetch((url, init) => {
      calls.push({ url, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.includes('/profile-submissions?')) return { body: { items: [row] } };
      return { body: {} };
    });
    render(
      <ReviewQueuePanel
        call={(path, method, body) =>
          fetch(`http://api.test/api/v1${path}`, { method: method ?? 'GET', body: body ? JSON.stringify(body) : undefined }).then(
            async (r) => ({ ok: r.ok, status: r.status, data: await r.json() }),
          )
        }
      />,
    );

    await waitFor(() => expect(screen.getAllByText(/عيادة النور/).length).toBeGreaterThan(0));
    // The before-and-after lines: the live address and the proposed one, both on screen.
    expect(screen.getByText('شارع قديم')).toBeInTheDocument();
    expect(screen.getByText('شارع الجمهورية ١٢')).toBeInTheDocument();
    expect(screen.getByText(/كشف أطفال/)).toBeInTheDocument();
    expect(screen.getByText(/المواعيد اتغيرت/)).toBeInTheDocument();

    // Approving is one request, and it is the only one that decides anything.
    fireEvent.click(screen.getByRole('button', { name: 'وافق وانشر' }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('/profile-submissions/sub-1/approve') && c.method === 'POST')).toBe(true));
  });

  it('refuses a rejection without a reason, and sends one with it', async () => {
    const calls: Array<{ url: string; method?: string }> = [];
    mockFetch((url, init) => {
      calls.push({ url, method: init?.method });
      if (url.includes('/profile-submissions?')) return { body: { items: [row] } };
      return { body: {} };
    });
    render(
      <ReviewQueuePanel
        call={(path, method, body) =>
          fetch(`http://api.test/api/v1${path}`, { method: method ?? 'GET', body: body ? JSON.stringify(body) : undefined }).then(
            async (r) => ({ ok: r.ok, status: r.status, data: await r.json() }),
          )
        }
      />,
    );
    await waitFor(() => expect(screen.getAllByText(/عيادة النور/).length).toBeGreaterThan(0));

    const reject = screen.getByRole('button', { name: 'ارفض' }) as HTMLButtonElement;
    expect(reject.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('سبب الرفض أو ملاحظة'), { target: { value: 'العنوان مش كامل' } });
    expect(reject.disabled).toBe(false);
    fireEvent.click(reject);
    await waitFor(() => expect(calls.some((c) => c.url.includes('/profile-submissions/sub-1/reject'))).toBe(true));
  });
});

describe('the facility panel while review is on', () => {
  const profile = {
    organization: { id: 'o1', name: 'عيادة النور', description: null, logoUrl: null },
    branch: {
      id: 'b1',
      name: 'الفرع',
      addressLine: 'شارع قديم',
      phone: null,
      directions: null,
      latitude: null,
      longitude: null,
      photoUrls: [],
      hours: [],
    },
  };

  it('submits a request instead of publishing, and says the page stays as it is', async () => {
    const calls: Array<{ url: string; method?: string }> = [];
    mockFetch((url, init) => {
      calls.push({ url, method: init?.method });
      if (url.endsWith('/profile-submission')) return { body: { review: true, pending: null, lastDecision: null } };
      if (url.endsWith('/profile')) return { body: profile };
      return { body: {} };
    });
    render(
      <ClinicProfilePanel
        call={(path, method, body) =>
          fetch(`http://api.test/api/v1${path}`, { method: method ?? 'GET', body: body ? JSON.stringify(body) : undefined }).then(
            async (r) => ({ ok: r.ok, status: r.status, data: await r.json() }),
          )
        }
        organizationId="o1"
        branchId="b1"
      />,
    );

    await waitFor(() => expect(screen.getByRole('button', { name: /ابعت التعديل للمراجعة/ })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('عنوان المكان'), { target: { value: 'شارع جديد ٥' } });
    fireEvent.click(screen.getByRole('button', { name: /ابعت التعديل للمراجعة/ }));
    // A POST to the submission route, and no PATCH to the live profile.
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/profile-submission') && c.method === 'POST')).toBe(true));
    expect(calls.some((c) => c.url.endsWith('/profile') && c.method === 'PATCH')).toBe(false);
  });

  it('saves straight to the live profile while review is off, exactly as before', async () => {
    const calls: Array<{ url: string; method?: string }> = [];
    mockFetch((url, init) => {
      calls.push({ url, method: init?.method });
      if (url.endsWith('/profile-submission')) return { body: { review: false, pending: null, lastDecision: null } };
      if (url.endsWith('/profile')) return { body: profile };
      return { body: {} };
    });
    render(
      <ClinicProfilePanel
        call={(path, method, body) =>
          fetch(`http://api.test/api/v1${path}`, { method: method ?? 'GET', body: body ? JSON.stringify(body) : undefined }).then(
            async (r) => ({ ok: r.ok, status: r.status, data: await r.json() }),
          )
        }
        organizationId="o1"
        branchId="b1"
      />,
    );

    await waitFor(() => expect(screen.getByRole('button', { name: /حفظ بيانات/ })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /حفظ بيانات/ }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/profile') && c.method === 'PATCH')).toBe(true));
  });
});
