import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import HomepageSettingsPanel from '../../app/_components/HomepageSettingsPanel';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

/**
 * The banner block under the quick words, in «الرئيسية».
 *
 * He asked for the picture, the link and the dates in that area, so the block lives beside the words and manages the
 * same ad the «المفاتيح والمساحات» tab manages. What it must not do is leave him with a saved banner nobody can see:
 * the switch that turns the space on is shown here, with the state it is in.
 */
const settings = {
  greetingAr: '',
  headlineAr: '',
  sublineAr: '',
  searchPlaceholderAr: '',
  quickChips: [{ label: 'أسنان', kind: 'search', target: 'أسنان', enabled: true }],
  sections: [],
  trustLineAr: '',
  rankingNoteAr: '',
  updatedAt: null,
};

const ad = {
  id: 'ad-1',
  placement: 'HOME_CHIPS_BANNER',
  titleAr: 'بانر العروض',
  linkUrl: 'https://example.test/offer',
  imageUrl: '/public/ads/ad-1/image?v=1',
  width: 1200,
  height: 300,
  smallUrl: null,
  startsOn: '2026-12-01',
  endsOn: '2026-12-31',
  isActive: true,
  position: 0,
  byteSize: 1000,
};

const panel = ({ on, ads = [] }: { on: boolean; ads?: Array<Record<string, unknown>> }) => {
  const call = vi.fn(async (path: string, method?: string) => {
    if (method === 'PATCH') return { ok: true, status: 200, data: {} };
    if (path === '/manage/features') return { ok: true, status: 200, data: [{ key: 'ADS_HOME_CHIPS_BANNER', isEnabled: on }] };
    if (path === '/manage/ads') return { ok: true, status: 200, data: { items: ads } };
    return { ok: true, status: 200, data: settings };
  });
  render(<HomepageSettingsPanel call={call} />);
  return call;
};

describe('home page settings: the banner under the quick words', () => {
  it('says the space is closed, and opens it from here', async () => {
    const call = panel({ on: false });

    expect(await screen.findByText('المساحة مقفولة')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'افتح المساحة' }));

    await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/features/ADS_HOME_CHIPS_BANNER', 'PATCH', { enabled: true }));
  });

  it('closes it again when it is open', async () => {
    const call = panel({ on: true });

    expect(await screen.findByText('المساحة مفتوحة')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'اقفل المساحة' }));

    await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/features/ADS_HOME_CHIPS_BANNER', 'PATCH', { enabled: false }));
  });

  it('lists the banner he already put there, with its link and its dates', async () => {
    panel({ on: true, ads: [ad] });

    expect(await screen.findByText('بانر العروض')).toBeInTheDocument();
    expect(screen.getByText(/من 2026-12-01/)).toBeInTheDocument();
    expect(screen.getByText(/لحد 2026-12-31/)).toBeInTheDocument();
  });

  it('offers the same upload form the ad spaces use, for this space', async () => {
    panel({ on: true });

    fireEvent.click(await screen.findByRole('button', { name: 'إعلان جديد في المساحة دي' }));
    expect(screen.getByLabelText('عنوان الإعلان')).toBeInTheDocument();
    expect(screen.getByLabelText(/اللينك/)).toBeInTheDocument();
    expect(screen.getByLabelText('من تاريخ (اختياري)')).toBeInTheDocument();
    expect(screen.getByLabelText('لحد تاريخ (اختياري)')).toBeInTheDocument();
    expect(screen.getByLabelText('الصورة')).toBeInTheDocument();
  });
});
