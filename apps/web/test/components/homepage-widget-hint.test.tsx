import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import HomepageSettingsPanel from '../../app/_components/HomepageSettingsPanel';

/**
 * The «اعرف دورك» card's line, edited from the panel.
 *
 * The owner's rule is that the words on the page are his, not a deploy's: the line that says where the booking number
 * and the code come from is a field here, it shows what is stored, and saving sends what he typed. Clearing it sends an
 * empty string, which the API stores as nothing so the page falls back to the approved wording.
 */
const settings = (hintAr?: string) => ({
  greetingAr: '',
  headlineAr: '',
  sublineAr: '',
  searchPlaceholderAr: '',
  quickChips: [],
  sections: [
    {
      key: 'widget',
      enabled: true,
      limit: 1,
      titleAr: 'عندك حجز؟',
      sublineAr: 'سطر',
      ...(hintAr ? { hintAr } : {}),
      buttonAr: 'اعرض الدور',
      href: '/manage-booking',
    },
  ],
  trustLineAr: '',
  rankingNoteAr: '',
  updatedAt: null,
});

describe('home page settings: the card under «اعرف دورك»', () => {
  it('shows the line that is stored and sends the one he types', async () => {
    const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
      void path;
      void body;
      if (method === 'PATCH') return { ok: true, status: 200, data: settings('سطر قديم.') };
      return { ok: true, status: 200, data: settings('سطر قديم.') };
    });
    render(<HomepageSettingsPanel call={call} />);

    const field = await screen.findByLabelText('السطر التوضيحي تحت العنوان');
    expect((field as HTMLTextAreaElement).value).toBe('سطر قديم.');

    fireEvent.change(field, { target: { value: 'سطر جديد كتبه بنفسه.' } });
    fireEvent.click(screen.getByRole('button', { name: /احفظ الرئيسية/ }));

    await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/homepage', 'PATCH', expect.anything()));
    const body = (call.mock.calls.find((c) => c[1] === 'PATCH')?.[2] ?? {}) as { sections?: Array<Record<string, unknown>> };
    expect(body.sections?.[0]).toMatchObject({ key: 'widget', hintAr: 'سطر جديد كتبه بنفسه.' });
  });

  it('sends an empty line when he clears the field, so the approved wording comes back', async () => {
    const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
      void path;
      void body;
      return method === 'PATCH' ? { ok: true, status: 200, data: settings() } : { ok: true, status: 200, data: settings('سطر قديم.') };
    });
    render(<HomepageSettingsPanel call={call} />);

    const field = await screen.findByLabelText('السطر التوضيحي تحت العنوان');
    fireEvent.change(field, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /احفظ الرئيسية/ }));

    await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/homepage', 'PATCH', expect.anything()));
    const body = (call.mock.calls.find((c) => c[1] === 'PATCH')?.[2] ?? {}) as { sections?: Array<Record<string, unknown>> };
    expect(body.sections?.[0]).toMatchObject({ key: 'widget', hintAr: '' });
  });
});
