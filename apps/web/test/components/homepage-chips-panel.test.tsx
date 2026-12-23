import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import HomepageSettingsPanel from '../../app/_components/HomepageSettingsPanel';

/**
 * The quick words, edited in «الرئيسية».
 *
 * He asked what the words under the search box belonged to, and the honest answer was that they were fixed in the code:
 * two anchors into the page and two searches. The panel now owns them — the words, what each one does, their order, and
 * whether it shows — and these tests are the four things he can do to them without a deploy.
 */
const saved = (chips: Array<Record<string, unknown>>) => ({
  greetingAr: '',
  headlineAr: '',
  sublineAr: '',
  searchPlaceholderAr: '',
  quickChips: chips,
  sections: [],
  trustLineAr: '',
  rankingNoteAr: '',
  updatedAt: null,
});

const panel = (chips: Array<Record<string, unknown>>) => {
  // The API answers a save with the settings as it now holds them, and the panel redraws from that answer.
  const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
    if (method === 'PATCH') return { ok: true, status: 200, data: { ...saved(chips), ...((body ?? {}) as Record<string, unknown>) } };
    return { ok: true, status: 200, data: path === '/manage/homepage' ? saved(chips) : {} };
  });
  render(<HomepageSettingsPanel call={call} />);
  return call;
};

const savedChips = async (call: ReturnType<typeof panel>) => {
  fireEvent.click(screen.getByRole('button', { name: /احفظ الرئيسية/ }));
  await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/homepage', 'PATCH', expect.anything()));
  // The last save, not the first: a test that adds a word and then deletes one saves twice.
  const patch = [...call.mock.calls].reverse().find((c) => c[1] === 'PATCH');
  const body = (patch?.[2] ?? {}) as { quickChips?: Array<Record<string, unknown>> };
  return body.quickChips ?? [];
};

describe('home page settings: the quick words under the search box', () => {
  it('opens with the words he saved, each saying what it does and where it goes', async () => {
    panel([
      { label: 'مفتوح الآن', kind: 'section', target: 'open-now', enabled: true },
      { label: 'أسنان', kind: 'search', target: 'أسنان', enabled: true },
    ]);

    expect(await screen.findByLabelText('كلمة 1')).toHaveValue('مفتوح الآن');
    expect(screen.getByLabelText('نوع الكلمة 1')).toHaveValue('section');
    expect(screen.getByLabelText('قسم الكلمة 1')).toHaveValue('open-now');
    expect(screen.getByLabelText('كلمة 2')).toHaveValue('أسنان');
    expect(screen.getByLabelText('نوع الكلمة 2')).toHaveValue('search');
    expect(screen.getByLabelText('بحث الكلمة 2')).toHaveValue('أسنان');
  });

  it('saves the four words untouched when he changes nothing', async () => {
    const call = panel([
      { label: 'مواعيد النهاردة', kind: 'section', target: 'today-slots', enabled: true },
      { label: 'مفتوح الآن', kind: 'section', target: 'open-now', enabled: true },
      { label: 'أسنان', kind: 'search', target: 'أسنان', enabled: true },
      { label: 'معامل التحاليل', kind: 'search', target: 'معامل التحاليل', enabled: true },
    ]);
    await screen.findByLabelText('كلمة 1');

    expect(await savedChips(call)).toEqual([
      { label: 'مواعيد النهاردة', kind: 'section', target: 'today-slots', enabled: true },
      { label: 'مفتوح الآن', kind: 'section', target: 'open-now', enabled: true },
      { label: 'أسنان', kind: 'search', target: 'أسنان', enabled: true },
      { label: 'معامل التحاليل', kind: 'search', target: 'معامل التحاليل', enabled: true },
    ]);
  });

  it('points a word at another section, and hides one without losing it', async () => {
    const call = panel([
      { label: 'مفتوح الآن', kind: 'section', target: 'open-now', enabled: true },
      { label: 'أسنان', kind: 'search', target: 'أسنان', enabled: true },
    ]);
    await screen.findByLabelText('كلمة 1');

    fireEvent.change(screen.getByLabelText('قسم الكلمة 1'), { target: { value: 'offers' } });
    fireEvent.click(screen.getByLabelText('إظهار الكلمة 2'));

    expect(await savedChips(call)).toEqual([
      { label: 'مفتوح الآن', kind: 'section', target: 'offers', enabled: true },
      { label: 'أسنان', kind: 'search', target: 'أسنان', enabled: false },
    ]);
  });

  it('reorders them with the arrows, which is the order the page draws', async () => {
    const call = panel([
      { label: 'أسنان', kind: 'search', target: 'أسنان', enabled: true },
      { label: 'مفتوح الآن', kind: 'section', target: 'open-now', enabled: true },
    ]);
    await screen.findByLabelText('كلمة 1');

    fireEvent.click(screen.getByRole('button', { name: 'انزل الكلمة 1' }));

    expect((await savedChips(call)).map((chip) => chip.label)).toEqual(['مفتوح الآن', 'أسنان']);
  });

  it('adds a word and deletes one', async () => {
    const call = panel([{ label: 'أسنان', kind: 'search', target: 'أسنان', enabled: true }]);
    await screen.findByLabelText('كلمة 1');

    fireEvent.click(screen.getByRole('button', { name: '+ كلمة' }));
    fireEvent.change(screen.getByLabelText('كلمة 2'), { target: { value: 'صيدلية' } });
    fireEvent.change(screen.getByLabelText('بحث الكلمة 2'), { target: { value: 'صيدلية' } });

    const afterAdd = await savedChips(call);
    expect(afterAdd).toHaveLength(2);
    expect(afterAdd[1]).toEqual({ label: 'صيدلية', kind: 'search', target: 'صيدلية', enabled: true });

    fireEvent.click(screen.getByRole('button', { name: 'امسح الكلمة 1' }));
    expect(await savedChips(call)).toEqual([{ label: 'صيدلية', kind: 'search', target: 'صيدلية', enabled: true }]);
  });
});
