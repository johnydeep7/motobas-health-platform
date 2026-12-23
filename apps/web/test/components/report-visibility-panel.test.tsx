import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ReportVisibilityPanel from '../../app/_components/ReportVisibilityPanel';

/**
 * The clinic's own switches: a report the owner closed is shown closed and cannot be opened here, and what the clinic
 * hides is saved for that clinic alone.
 */
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('a clinic hiding reports from its own screen', () => {
  it("shows the reports the owner closed as locked, and saves only the clinic's own choices", async () => {
    const calls: Array<{ url: string; method?: string; body?: unknown }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (init?.method === 'PATCH')
          return { ok: true, json: async () => ({ hidden: ['peak', 'forecast'], locked: ['peak'], own: ['forecast'] }) };
        return { ok: true, json: async () => ({ hidden: ['peak'], locked: ['peak'], own: [] }) };
      }),
    );
    render(<ReportVisibilityPanel organizationId="org-1" canEdit />);
    const locked = await screen.findByLabelText('أوقات الزحمة (اليوم × الساعة) ظاهر');
    expect((locked as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText('مقفول من إدارة ميعاد')).toBeInTheDocument();

    const forecast = screen.getByLabelText('توقع الأيام الجاية ظاهر');
    fireEvent.click(forecast);
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    const patch = calls.find((c) => c.method === 'PATCH')!;
    expect(patch.url).toBe('/api/v1/bookings/organizations/org-1/report-switches');
    expect(patch.body).toEqual({ hidden: ['peak', 'forecast'] });
    expect(await screen.findByText(/اتحفظ/)).toBeInTheDocument();
  });

  it('says why a save was refused instead of pretending it worked', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) =>
        init?.method === 'PATCH'
          ? { ok: false, json: async () => ({ message: 'فيه تقرير مقفول من إدارة ميعاد، مش من حق العيادة تفتحه.' }) }
          : { ok: true, json: async () => ({ hidden: [], locked: [], own: [] }) },
      ),
    );
    render(<ReportVisibilityPanel organizationId="org-1" canEdit />);
    await screen.findByLabelText('تقرير اليوم (أرقام اليوم) ظاهر');
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));
    expect(await screen.findByText(/مقفول من إدارة ميعاد، مش من حق/)).toBeInTheDocument();
  });
});
