import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import SiteTextsPanel from '../../app/_components/SiteTextsPanel';

/**
 * «النصوص»: the screen that changes a sentence on a page. These tests cover what he does there — read the line as the
 * visitor reads it, write his own, put the shipped one back — and the two things the screen must not do: send a line he
 * did not touch, or lose the sentence the code ships.
 */
const DATA = {
  groups: [
    {
      group: 'about',
      labelAr: 'عن ميعاد',
      items: [
        {
          key: 'about.title',
          label: 'عنوان الصفحة',
          defaultAr: 'مطوبس كلها في مكان واحد',
          textAr: 'مطوبس كلها في مكان واحد',
          isOverridden: false,
        },
        { key: 'about.note', label: 'ملاحظة تحت السطر', defaultAr: 'مجاني للمريض.', textAr: 'مجاني للمريض.', isOverridden: false },
      ],
    },
    {
      group: 'trust',
      labelAr: 'التوثيق',
      items: [{ key: 'trust.title', label: 'عنوان صفحة التوثيق', defaultAr: 'التوثيق', textAr: 'التوثيق', isOverridden: false }],
    },
  ],
  totals: { keys: 3, overridden: 0 },
};

type Write = { path: string; method?: string; body?: Record<string, unknown> };
function harness(write: { ok?: boolean; status?: number; data?: unknown; read?: unknown } = {}) {
  const writes: Write[] = [];
  const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
    if (method === 'PATCH') {
      writes.push({ path, method, body: body as Record<string, unknown> });
      return { ok: write.ok ?? true, status: write.status ?? 200, data: write.data ?? { ...DATA, changed: 1 } };
    }
    return { ok: true, status: 200, data: write.read ?? DATA };
  });
  return { call, writes };
}

afterEach(() => vi.clearAllMocks());

describe('the texts panel', () => {
  it('shows one page at a time, with the sentence in force and the shipped one under it', async () => {
    const { call } = harness();
    render(<SiteTextsPanel call={call} />);

    expect(await screen.findByText('عنوان الصفحة')).toBeInTheDocument();
    const field = screen.getByLabelText('عنوان الصفحة') as HTMLTextAreaElement;
    expect(field.value).toBe('مطوبس كلها في مكان واحد');
    expect(screen.getByText(/الأصل: مطوبس كلها في مكان واحد/)).toBeInTheDocument();
    // The other page's line is not drawn until he picks that page.
    expect(screen.queryByText('عنوان صفحة التوثيق')).toBeNull();
  });

  it('counts what he changed, and saves only the lines he touched', async () => {
    const { call, writes } = harness();
    render(<SiteTextsPanel call={call} />);

    const field = (await screen.findByLabelText('عنوان الصفحة')) as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: 'مطوبس في مكان واحد' } });
    expect(screen.getByText(/فيه 1 نص متغيّر/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/texts');
    expect(writes[0].body?.texts).toEqual([{ key: 'about.title', textAr: 'مطوبس في مكان واحد' }]);
    expect(await screen.findByText(/اتحفظ/)).toBeInTheDocument();
  });

  it('puts the shipped sentence back into the field, and sends the empty value that means «الأصل»', async () => {
    // He had already changed this line: the field holds his words, and «رجّع الأصل» puts the shipped one back.
    const overridden = {
      ...DATA,
      groups: [{ ...DATA.groups[0], items: [{ ...DATA.groups[0].items[0], textAr: 'نص قديم', isOverridden: true }] }, DATA.groups[1]],
    };
    const { call, writes } = harness({ read: overridden, data: { ...overridden, changed: 1 } });
    render(<SiteTextsPanel call={call} />);

    await screen.findByText('عنوان الصفحة');
    fireEvent.click(screen.getAllByRole('button', { name: 'رجّع الأصل' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body?.texts).toEqual([{ key: 'about.title', textAr: 'مطوبس كلها في مكان واحد' }]);
  });

  it('says there is nothing to save instead of sending an empty save', async () => {
    const { call, writes } = harness();
    render(<SiteTextsPanel call={call} />);

    await screen.findByText('عنوان الصفحة');
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    expect(await screen.findByText(/مفيش تغيير عن اللي كان محفوظ/)).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('finds a line by its words or its key, across every page', async () => {
    const { call } = harness();
    render(<SiteTextsPanel call={call} />);

    await screen.findByText('عنوان الصفحة');
    fireEvent.change(screen.getByPlaceholderText('مثال: عنوان الصفحة'), { target: { value: 'trust.title' } });

    expect(await screen.findByText('عنوان صفحة التوثيق')).toBeInTheDocument();
    expect(screen.queryByText('عنوان الصفحة')).toBeNull();
  });

  it('shows what the server said when the save is refused', async () => {
    const { call } = harness({ ok: false, status: 400, data: { message: 'فيه نص مش معروف في المنصة.' } });
    render(<SiteTextsPanel call={call} />);

    const field = (await screen.findByLabelText('عنوان الصفحة')) as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: 'حاجة تانية' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    expect(await screen.findByText(/فيه نص مش معروف في المنصة/)).toBeInTheDocument();
  });

  it('says it could not read the texts instead of drawing an empty screen', async () => {
    const call = vi.fn(async () => ({ ok: false, status: 500, data: {} }));
    render(<SiteTextsPanel call={call} />);
    expect(await screen.findByText(/مقدرتش أجيب النصوص/)).toBeInTheDocument();
  });
});
