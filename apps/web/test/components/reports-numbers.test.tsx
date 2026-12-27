import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import ReportsPanel from '../../app/_components/ReportsPanel';

/**
 * The big number on a clinic's report and the percentages beside it.
 *
 * On 22 December 2026 the owner's screen showed «٩ حجز في الفترة» next to «٦٤.٣٪ إلغاء» for a month that held 28
 * bookings: the tile was reading activeBookings while the percentages were divided by all 28. Nine bookings and 64%
 * cancellations cannot both be true, so the figure now is the period's total, the active count is the line under it,
 * and every percentage says what it was divided by.
 */
const DAY = {
  date: '2026-12-22',
  hours: [],
  totals: { bookings: 0, activeBookings: 0, distinctPatients: 0, byStatus: {} },
  byBranch: [],
  truncated: false,
  bookings: [],
};

const statsWith = (bookings: number, activeBookings: number, cancelPct: number | null) => ({
  from: '2026-11-23',
  to: '2026-12-22',
  totals: {
    bookings,
    activeBookings,
    distinctPatients: 7,
    returningPatients: 0,
    newPatients: 7,
    byStatus: { CANCELLED: bookings - activeBookings },
  },
  rates: { cancelPct, noShowPct: 0, expiredPct: 0, bases: { cancel: bookings, noShow: 2, expired: bookings } },
  daily: [{ date: '2026-12-19', bookings }],
  weekdays: [{ weekday: 0, name: 'السبت', avgBookings: 1.5 }],
  hours: [{ hour: 10, bookings: 1 }],
  services: [{ name: 'كشف', bookings, pct: 100 }],
  trendPct: null,
  peak: { cells: [], max: 1, weekdays: ['السبت'] },
  forecast: { method: 'متوسط', confidence: 'low', items: [] },
  insights: [],
});

const tile = (label: string) => {
  const t = screen.getByText(label).closest('.report-tile');
  if (!t) throw new Error(`no tile labelled ${label}`);
  return t as HTMLElement;
};

const renderWith = async (stats: ReturnType<typeof statsWith>) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => ({ hidden: [] }) })),
  );
  const load = async (path: string) => ({ ok: true, status: 200, data: path.includes('day') ? DAY : stats });
  render(<ReportsPanel load={load} base="/reports" />);
  await screen.findByText('حجز في الفترة');
};

describe('the period report adds up', () => {
  it('counts every booking in the period, and says how many of them are active', async () => {
    await renderWith(statsWith(28, 9, 64.3));

    // The big figure is the period's total, not the active slice.
    expect(await screen.findByText('٢٨')).toBeInTheDocument();
    expect(screen.getByText('منهم ٩ فعّال')).toBeInTheDocument();
  });

  it('shows what each percentage was divided by', async () => {
    await renderWith(statsWith(28, 9, 64.3));

    await waitFor(() => expect(screen.getByText('٦٤.٣٪')).toBeInTheDocument());
    expect(screen.getAllByText('من أصل ٢٨').length).toBeGreaterThanOrEqual(1);
  });

  it('reads plainly when nothing was cancelled', async () => {
    await renderWith(statsWith(9, 9, 0));

    expect(await screen.findByText('٩')).toBeInTheDocument();
    expect(screen.getByText('منهم ٩ فعّال')).toBeInTheDocument();
    // A zero rate is said in a word: «٠٪» is a dot before a percent sign, and reads as nothing at all.
    expect(within(tile('إلغاء')).getByText('مفيش')).toBeInTheDocument();
    expect(within(tile('عدم حضور')).getByText('مفيش')).toBeInTheDocument();
    expect(screen.queryByText('٠٪')).toBeNull();
    expect(screen.getAllByText('من أصل ٩').length).toBeGreaterThanOrEqual(1);
  });
});
