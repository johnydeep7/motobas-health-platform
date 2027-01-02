import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import SiteVisibilityPanel from '../../app/_components/SiteVisibilityPanel';

/**
 * «الظهور»: one switch per thing, each writing the field its own screen already writes. The test is about that — a
 * hidden row calls the same endpoint the owning tab calls, and nothing is deleted by hiding it.
 */
afterEach(() => {
  vi.clearAllMocks();
});

const DATA: Record<string, unknown> = {
  // The real endpoint wraps the rows in { items } while the other three answer an array; the panel reads both.
  '/manage/directory-listings': { items: [{ id: 'p1', nameAr: 'عيادة النور', kind: 'CLINIC', isPublished: true, villageNameAr: 'مطوبس' }] },
  '/manage/doctors': [
    {
      id: 'd1',
      fullName: 'د. منى',
      verification: 'VERIFIED',
      publicProfileEnabled: false,
      specialties: [{ specialty: { nameAr: 'أطفال' } }],
    },
  ],
  '/manage/specialties': [{ id: 's1', nameAr: 'أسنان', isActive: true }],
  '/manage/medical-services': [{ id: 'v1', nameAr: 'كشف', isActive: true }],
};

const fake = () =>
  vi.fn(async (path: string, method?: string) => {
    if (method && method !== 'GET') return { ok: true, status: 200, data: {} };
    return { ok: true, status: 200, data: DATA[path] ?? [] };
  });

describe('the visibility screen', () => {
  it('shows the four lists with how many of each are hidden', async () => {
    const call = fake();
    render(<SiteVisibilityPanel call={call} />);
    await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/directory-listings', 'GET', undefined, expect.any(AbortSignal)));
    expect(await screen.findByText(/الأماكن/)).toBeInTheDocument();
    // The doctor is not published, so the count says one is hidden.
    expect(screen.getByText(/مخفي 1/)).toBeInTheDocument();
  });

  it('a place switch calls the visibility endpoint the directory tab already uses', async () => {
    const call = fake();
    render(<SiteVisibilityPanel call={call} />);
    fireEvent.click(await screen.findByText(/الأماكن/));
    const box = await screen.findByLabelText('عيادة النور ظاهر');
    fireEvent.click(box);
    await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/directory-listings/p1/visibility', 'POST', { active: false }));
    expect(await screen.findByText(/اتخفى من الموقع/)).toBeInTheDocument();
  });

  it('a doctor switch writes the public page, and a specialty writes its own field', async () => {
    const call = fake();
    render(<SiteVisibilityPanel call={call} />);
    fireEvent.click(await screen.findByText(/الأطباء/));
    fireEvent.click(await screen.findByLabelText('د. منى ظاهر'));
    await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/doctors/d1/visibility', 'POST', { published: true }));

    fireEvent.click(screen.getByText(/التخصصات/));
    fireEvent.click(await screen.findByLabelText('أسنان ظاهر'));
    await waitFor(() => expect(call).toHaveBeenCalledWith('/manage/specialties/s1', 'PATCH', { nameAr: 'أسنان', isActive: false }));
  });

  it('the search box narrows every list at once', async () => {
    const call = fake();
    render(<SiteVisibilityPanel call={call} />);
    await screen.findByText(/الأماكن/);
    fireEvent.change(screen.getByLabelText('ابحث بالاسم'), { target: { value: 'منى' } });
    expect(await screen.findByLabelText('د. منى ظاهر')).toBeInTheDocument();
    expect(screen.queryByLabelText('عيادة النور ظاهر')).toBeNull();
  });
});
