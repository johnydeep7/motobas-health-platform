import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SeoTab } from '../../app/admin/manage/tabs/SeoTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «ظهورك على جوجل» in the panel: every specialty page and every specialty-in-a-village page, the words it says today,
// and what the owner replaces them with. The preview is the point of the screen, so the test reads the words the page
// would render, not just that a form exists.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const FACTS = {
  items: [
    {
      key: 'dental',
      nameAr: 'أسنان',
      kind: 'SPECIALITY',
      count: 2,
      nextSlotAt: null,
      villages: [{ nameAr: 'مطوبس', count: 2, nextSlotAt: null }],
    },
    { key: 'pharmacy', nameAr: 'صيدليات', kind: 'PLACE_TYPE', count: 0, nextSlotAt: null, villages: [] },
  ],
};

function panel(
  pages: Record<string, unknown> = {},
  onWrite?: (path: string, body: Record<string, unknown>) => { status?: number; body?: unknown } | undefined,
) {
  const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
  const stub = mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (method !== 'GET') {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      writes.push({ path, method, body });
      return onWrite?.(path, body) ?? { body: { pages: {}, updatedAt: null, count: 0 } };
    }
    if (path === '/manage/seo-pages/pages') return { body: FACTS };
    if (path === '/manage/seo-pages') return { body: { pages, updatedAt: null, count: Object.keys(pages).length } };
    return { body: {} };
  });
  return { writes, stub };
}

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«ظهورك على جوجل» - the pages', () => {
  it('lists every section with the numbers its words are built from', async () => {
    panel();
    render(<SeoTab setMsg={vi.fn()} />);

    expect(await screen.findByText('أسنان')).toBeInTheDocument();
    expect(screen.getByText(/2 أماكن/)).toBeInTheDocument();
    // A section with nothing in it is still here, because it still has a page that says so.
    expect(screen.getByText('صيدليات')).toBeInTheDocument();
    expect(screen.getByText(/مش بتظهر في جوجل/)).toBeInTheDocument();
  });

  it('opens a village page under its section, with the village in its address', async () => {
    panel();
    render(<SeoTab setMsg={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: /قرى \(1\)/ }));
    expect(screen.getByText('مطوبس')).toBeInTheDocument();
    // The section's own button comes first, the village's after it.
    fireEvent.click(screen.getAllByRole('button', { name: 'تعديل الكلام' })[1]);

    // The address is on the page twice on purpose: over the editor, and again in the Google preview.
    const paths = await screen.findAllByText(/specialty\/%D8%A3%D8%B3%D9%86%D8%A7%D9%86/);
    expect(paths.length).toBeGreaterThan(0);
  });
});

describe('«ظهورك على جوجل» - writing the words', () => {
  it('shows the words the page says today, and saves only what the owner typed', async () => {
    const { writes } = panel();
    render(<SeoTab setMsg={vi.fn()} />);

    fireEvent.click((await screen.findAllByRole('button', { name: 'تعديل الكلام' }))[0]);

    // The site's own title stands as the placeholder, so an empty field means «use these words», not «say nothing».
    const title = screen.getByLabelText('عنوان الصفحة');
    expect(title).toHaveAttribute('placeholder', 'دكاترة أسنان في مطوبس وقُراها · أرقام ومواعيد وحجز');

    fireEvent.change(screen.getByLabelText('الوصف'), { target: { value: 'دكاترة أسنان في مطوبس، مواعيد وتليفونات.' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/seo-pages');
    expect(writes[0].body.pageKey).toBe('specialty:dental');
    expect(writes[0].body.descriptionAr).toBe('دكاترة أسنان في مطوبس، مواعيد وتليفونات.');
    // The fields he left alone are sent empty, which is what returns them to the site's own words.
    expect(writes[0].body.titleAr).toBe('');
    expect(writes[0].body).not.toHaveProperty('isIndexable');
  });

  it('previews the result the way Google shows it, and warns when the title will be cut', async () => {
    panel();
    render(<SeoTab setMsg={vi.fn()} />);

    fireEvent.click((await screen.findAllByRole('button', { name: 'تعديل الكلام' }))[0]);
    fireEvent.change(screen.getByLabelText('عنوان الصفحة'), { target: { value: 'ع'.repeat(70) } });

    expect(screen.getAllByText('ع'.repeat(70)).length).toBeGreaterThan(0);
    expect(screen.getByText(/العنوان أطول من ٦٠ حرف/)).toBeInTheDocument();
  });

  it('switches a page off Google, and says so', async () => {
    const { writes } = panel();
    render(<SeoTab setMsg={vi.fn()} />);

    fireEvent.click((await screen.findAllByRole('button', { name: 'تعديل الكلام' }))[0]);
    fireEvent.click(screen.getByLabelText(/اقفل الصفحة عن جوجل/));
    expect(screen.getByText(/الصفحة دلوقتي مش هتظهر في نتايج البحث/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body.isIndexable).toBe(false);
  });

  it('shows the API refusal in Arabic when the save does not land', async () => {
    panel({}, () => ({ status: 400, body: { messageAr: 'مفتاح الصفحة مش معروف.' } }));
    render(<SeoTab setMsg={vi.fn()} />);

    fireEvent.click((await screen.findAllByRole('button', { name: 'تعديل الكلام' }))[0]);
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));
    expect(await screen.findByText('مفتاح الصفحة مش معروف.')).toBeInTheDocument();
  });
});
