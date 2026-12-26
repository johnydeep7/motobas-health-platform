import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import SiteTextsPanel from '../../app/_components/SiteTextsPanel';

/**
 * «النصوص» with the SEO group in it.
 *
 * The group is new, so what this holds is that it reaches him as a page he can edit: the nine lines are listed under
 * their own name, the holes those lines are filled with are explained once above them, and a save carries his sentence
 * to the API under the right key. Without that last part the tab would look right and change nothing.
 */

const seoItems = [
  { key: 'seo.title', label: 'عنوان صفحة التخصص في جوجل', defaultAr: '{subject} في مطوبس وقُراها', textAr: '', isOverridden: false },
  { key: 'seo.heading', label: 'العنوان الكبير أعلى صفحة التخصص', defaultAr: '{subject} في مطوبس وقُراها', textAr: '', isOverridden: false },
  { key: 'seo.village.title', label: 'عنوان صفحة القرية في جوجل', defaultAr: '{subject} في {village}', textAr: '', isOverridden: false },
  {
    key: 'seo.village.heading',
    label: 'العنوان الكبير أعلى صفحة القرية',
    defaultAr: '{subject} في {village}',
    textAr: '',
    isOverridden: false,
  },
  { key: 'seo.description', label: 'وصف صفحة التخصص والقرية في جوجل', defaultAr: '{count} {places}', textAr: '', isOverridden: false },
  { key: 'seo.intro', label: 'المقدمة أعلى صفحة التخصص والقرية', defaultAr: '{count} {places}', textAr: '', isOverridden: false },
  { key: 'seo.keywords', label: 'الكلمات المفتاحية', defaultAr: '{specialty} {place}', textAr: '', isOverridden: false },
  { key: 'seo.empty.description', label: 'وصف صفحة التخصص اللي لسه فاضية', defaultAr: 'مفيش {specialty}', textAr: '', isOverridden: false },
  { key: 'seo.empty.intro', label: 'مقدمة صفحة التخصص اللي لسه فاضية', defaultAr: 'لسه مفيش {kindWord}', textAr: '', isOverridden: false },
];

const answer = () => ({
  ok: true,
  status: 200,
  data: { groups: [{ group: 'seo', labelAr: 'صفحات التخصص والقرى (جوجل)', items: seoItems }] },
});

const callOf = () => {
  const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
  const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
    calls.push({ path, method, body });
    return answer();
  });
  return { call, calls };
};

describe('the SEO sentences in «النصوص»', () => {
  it('shows the group with its nine lines and explains the holes once', async () => {
    const { call } = callOf();
    render(<SiteTextsPanel call={call} />);

    await waitFor(() => expect(screen.getByRole('option', { name: /صفحات التخصص والقرى \(جوجل\) \(9\)/ })).toBeInTheDocument());

    const tokens = document.querySelector('[data-text-tokens]');
    expect(tokens).not.toBeNull();
    expect(tokens?.textContent).toContain('{specialty}');
    expect(tokens?.textContent).toContain('{count}');
    expect(document.querySelectorAll('[data-text-key]')).toHaveLength(9);
  });

  it('saves his sentence under the key the page reads', async () => {
    const { call, calls } = callOf();
    render(<SiteTextsPanel call={call} />);
    await waitFor(() => expect(screen.getByLabelText('عنوان صفحة التخصص في جوجل')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('عنوان صفحة التخصص في جوجل'), { target: { value: '{subject} — دليل مطوبس' } });
    expect(screen.getByText(/نص متغيّر/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    await waitFor(() => expect(calls.some((entry) => entry.method === 'PATCH')).toBe(true));
    const save = calls.find((entry) => entry.method === 'PATCH');
    expect(save?.path).toBe('/manage/texts');
    expect(save?.body).toMatchObject({ texts: [{ key: 'seo.title', textAr: '{subject} — دليل مطوبس' }] });
  });
});
