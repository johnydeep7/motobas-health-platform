import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import HomepageSettingsPanel from '../../app/_components/HomepageSettingsPanel';

/**
 * The pricing fields on the home page settings panel.
 *
 * What matters here is the empty state: a price he has not set must read as «غير محدد», never as a figure the panel
 * made up, and clearing a price must send null rather than zero. Zero is a price; blank is not.
 */
const settingsWith = (pricing: Record<string, number | null> | undefined) => ({
  greetingAr: '',
  headlineAr: '',
  sublineAr: '',
  searchPlaceholderAr: '',
  quickChips: [],
  sections: [],
  trustLineAr: '',
  rankingNoteAr: '',
  updatedAt: null,
  ...(pricing ? { pricing } : {}),
});

describe('home page settings: the placement prices', () => {
  it('shows «غير محدد» for every price he has not set, and never a number of its own', async () => {
    const call = vi.fn(async (path: string) => ({
      ok: true,
      status: 200,
      data: path === '/manage/homepage' ? settingsWith(undefined) : {},
    }));
    render(<HomepageSettingsPanel call={call} />);

    const featured = await screen.findByLabelText(/المكان المميز في التخصص/);
    expect((featured as HTMLInputElement).value).toBe('');
    expect(featured).toHaveAttribute('placeholder', 'غير محدد');
    for (const label of [/بانر العروض/, /الحجز المباشر، لكل حجز مؤكد/, /أقصى مبلغ شهري/, /الحجز المباشر مجاني لحد ما/]) {
      const field = screen.getByLabelText(label) as HTMLInputElement;
      expect(field.value).toBe('');
      expect(field).toHaveAttribute('placeholder', 'غير محدد');
    }
  });

  it('shows the prices he did set, and sends null when he clears one', async () => {
    const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
      void body;
      if (method === 'PATCH') return { ok: true, status: 200, data: {} };
      return {
        ok: true,
        status: 200,
        data: settingsWith({
          featuredSlotPriceEgp: 400,
          bannerPriceEgp: 600,
          bookingFeeEgp: 15,
          bookingFeeCapEgp: 500,
          freeBookingUntilClinics: 10,
        }),
      };
    });
    render(<HomepageSettingsPanel call={call} />);

    const featured = await screen.findByLabelText(/المكان المميز في التخصص/);
    expect((featured as HTMLInputElement).value).toBe('400');

    fireEvent.change(featured, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /احفظ الرئيسية/ }));

    await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/homepage', 'PATCH', expect.anything()));
    const patchCall = call.mock.calls.find((c) => c[1] === 'PATCH');
    const body = (patchCall?.[2] ?? {}) as Record<string, unknown>;
    expect(body.featuredSlotPriceEgp).toBeNull();
    expect(body.bannerPriceEgp).toBe(600);
    expect(body.bookingFeeEgp).toBe(15);
  });
});
