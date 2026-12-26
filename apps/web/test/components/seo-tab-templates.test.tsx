import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * «ظهورك على جوجل» after the sentences moved into «النصوص».
 *
 * The panel used to preview the words the code wrote. It now previews the words the table holds, so an edit he makes in
 * «النصوص» is what he sees here before saving a page. Two things must hold: the preview follows the table, and no raw
 * hole (`{count}`, `{subject}`) ever reaches the screen — a hole he can see is a hole a patient can see.
 */

vi.mock('../../app/admin/manage/shared', () => ({ api: vi.fn(), errOf: () => 'خطأ' }));

import { api } from '../../app/admin/manage/shared';
import { SeoTab } from '../../app/admin/manage/tabs/SeoTab';

const row = {
  key: 'dentistry',
  nameAr: 'أسنان',
  kind: 'SPECIALITY' as const,
  count: 2,
  nextSlotAt: null,
  villages: [{ nameAr: 'برمبال', count: 1, nextSlotAt: null }],
};

const routes: Record<string, unknown> = {
  '/manage/seo-pages/pages': { items: [row] },
  '/manage/seo-pages': { pages: {}, updatedAt: null },
  // His own sentences, written in «النصوص»: the preview must read these, not the code's.
  '/public/texts': { texts: { 'seo.title': 'قسم {specialty} — ميعاد', 'seo.heading': 'قسم {specialty} — ميعاد' } },
};

vi.mocked(api).mockImplementation((async (path: string) => ({ ok: true, status: 200, data: routes[path] ?? {} })) as never);

describe('the SEO panel', () => {
  it('previews the words the table holds, with every hole filled', async () => {
    render(<SeoTab setMsg={() => undefined} />);

    await waitFor(() => expect(screen.getByRole('heading', { name: 'ظهورك على جوجل' })).toBeInTheDocument());
    await waitFor(() => expect(screen.getByText('أسنان')).toBeInTheDocument());

    fireEvent.click(screen.getAllByRole('button', { name: 'تعديل الكلام' })[0]);

    await waitFor(() => expect(screen.getByRole('heading', { name: 'تعديل صفحة' })).toBeInTheDocument());
    expect(screen.getAllByText('قسم أسنان — ميعاد').length).toBeGreaterThan(0);
    expect(document.body.textContent ?? '').not.toContain('{');
  });
});
