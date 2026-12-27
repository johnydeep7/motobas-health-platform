import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import HomepageSettingsPanel from '../../app/_components/HomepageSettingsPanel';

/**
 * «تحدي الشهر» in the panel: the switch, the figure it counts, the goal and the floor.
 *
 * The figure is never typed by hand — the panel only picks which count the bar reads — so what is checked here is that
 * the choice, the goal and the floor reach the API, and that picking another figure brings that figure's own goal with
 * it instead of leaving the bar on a goal that belonged to a different count.
 */
const settings = (challenge: Record<string, unknown>) => ({
  greetingAr: '',
  headlineAr: '',
  sublineAr: '',
  kickerAr: '',
  searchPlaceholderAr: '',
  quickChips: [],
  sections: [
    {
      key: 'challenge',
      enabled: true,
      limit: 1,
      metric: 'BOOKINGS_MONTH',
      target: 100,
      minValue: 5,
      titleAr: 'الدليل بيكبر',
      sublineAr: 'وفاضل {remaining}.',
      buttonAr: 'ابحث عن مكان',
      href: '/search',
      ...challenge,
    },
  ],
  trustLineAr: '',
  rankingNoteAr: '',
  updatedAt: null,
});

const panel = (challenge: Record<string, unknown> = {}) => {
  const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
    void body;
    if (method === 'PATCH') return { ok: true, status: 200, data: settings(challenge) };
    return { ok: true, status: 200, data: path === '/manage/homepage' ? settings(challenge) : {} };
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

describe('home page settings: the month challenge', () => {
  it('shows the figure, the goal and the floor the API sent, and saves them unchanged', async () => {
    const call = panel();
    const metric = await screen.findByLabelText(/الرقم اللي تحدي الشهر بيعدّه/);
    expect(metric).toHaveValue('BOOKINGS_MONTH');

    const section = await savedSection(call);
    expect(section.key).toBe('challenge');
    expect(section.metric).toBe('BOOKINGS_MONTH');
    expect(section.target).toBe(100);
    expect(section.minValue).toBe(5);
    expect(section.titleAr).toBe('الدليل بيكبر');
    expect(section.href).toBe('/search');
  });

  it('picking another figure brings its own goal and floor, and saves them', async () => {
    const call = panel();
    const metric = await screen.findByLabelText(/الرقم اللي تحدي الشهر بيعدّه/);
    fireEvent.change(metric, { target: { value: 'VISITS_MONTH' } });

    const section = await savedSection(call);
    expect(section.metric).toBe('VISITS_MONTH');
    // A thousand page views is a different goal from a hundred bookings, and the bar must not keep the old one.
    expect(section.target).toBe(1000);
    expect(section.minValue).toBe(20);
  });

  it('switching the section off saves it off, so the bar leaves the page', async () => {
    const call = panel();
    const shown = await screen.findByLabelText('ظاهر');
    fireEvent.click(shown);

    const section = await savedSection(call);
    expect(section.enabled).toBe(false);
  });

  it('sends the words he wrote for the number, and drops an empty one', async () => {
    const call = panel({ unitAr: 'مكان في الدليل' });
    const unit = await screen.findByDisplayValue('مكان في الدليل');
    fireEvent.change(unit, { target: { value: '  ' } });

    const section = await savedSection(call);
    expect(section).not.toHaveProperty('unitAr');
  });
});
