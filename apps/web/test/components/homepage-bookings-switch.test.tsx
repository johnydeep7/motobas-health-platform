import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import HomepageSettingsPanel from '../../app/_components/HomepageSettingsPanel';

/**
 * The booking line's own switch, in «الرئيسية» beside the other numbers.
 *
 * The line is off until the owner turns it on: the count behind it includes test bookings, and a visitor must not read
 * them as real activity. So the panel has to send the switch as off when he has not touched it, and as on when he ticks
 * it, without a deploy either way.
 */
const settings = (stats: Record<string, unknown>) => ({
  greetingAr: '',
  headlineAr: '',
  sublineAr: '',
  searchPlaceholderAr: '',
  quickChips: [],
  sections: [
    {
      key: 'stats',
      enabled: true,
      limit: 4,
      minBookings: 5,
      tiles: [
        { key: 'places', enabled: true },
        { key: 'villages', enabled: true },
      ],
      ...stats,
    },
  ],
  trustLineAr: '',
  rankingNoteAr: '',
  updatedAt: null,
});

const panel = (stats: Record<string, unknown>) => {
  const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
    void body;
    if (method === 'PATCH') return { ok: true, status: 200, data: {} };
    return { ok: true, status: 200, data: path === '/manage/homepage' ? settings(stats) : {} };
  });
  render(<HomepageSettingsPanel call={call} />);
  return call;
};

const savedSection = async (call: ReturnType<typeof panel>) => {
  fireEvent.click(screen.getByRole('button', { name: /احفظ الرئيسية/ }));
  await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/homepage', 'PATCH', expect.anything()));
  const patch = call.mock.calls.find((c) => c[1] === 'PATCH');
  const body = (patch?.[2] ?? {}) as { sections?: Array<Record<string, unknown>> };
  return body.sections?.[0] ?? {};
};

describe('home page settings: the booking figure switch', () => {
  it('shows the switch off by default, and saves it off when he leaves it alone', async () => {
    const call = panel({});
    const box = await screen.findByLabelText(/إظهار سطر عدد الحجوزات المؤكدة هذا الشهر/);
    expect(box).not.toBeChecked();

    const section = await savedSection(call);
    expect(section.key).toBe('stats');
    expect(section.showBookings).toBe(false);
    // The rest of the section is saved exactly as it was: the switch touches no other number.
    expect(section.minBookings).toBe(5);
    expect(section.tiles).toHaveLength(2);
  });

  it('turns the line on from the panel, with no deploy', async () => {
    const call = panel({});
    const box = await screen.findByLabelText(/إظهار سطر عدد الحجوزات المؤكدة هذا الشهر/);
    fireEvent.click(box);
    expect(box).toBeChecked();

    const section = await savedSection(call);
    expect(section.showBookings).toBe(true);
  });

  it('shows a line he already turned on as on when the panel opens', async () => {
    panel({ showBookings: true });
    expect(await screen.findByLabelText(/إظهار سطر عدد الحجوزات المؤكدة هذا الشهر/)).toBeChecked();
  });
});
