import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import SiteNavSettingsPanel from '../../app/_components/SiteNavSettingsPanel';

const ITEMS = [
  { id: 'home', label: 'الرئيسية', enabled: true, href: '/', title: 'الرئيسية' },
  { id: 'doctors', label: 'الأطباء', enabled: true, href: '/doctors', title: 'الأطباء' },
  { id: 'contact', label: 'تواصل', enabled: false, href: '#contact', title: 'تواصل' },
];

type Reply = { ok: boolean; status: number; data: unknown };

const stub = (read: () => Reply, write?: () => Reply) =>
  vi.fn(async (path: string, method = 'GET') => {
    if (method === 'GET') return read();
    return write ? write() : { ok: true, status: 200, data: { items: ITEMS } };
  });

describe('the nav bar screen', () => {
  it('reads the four links once and shows each one with the page it opens', async () => {
    const call = stub(() => ({ ok: true, status: 200, data: { items: ITEMS } }));
    render(<SiteNavSettingsPanel call={call} />);

    expect(await screen.findByLabelText('اسم العنصر الرئيسية')).toHaveValue('الرئيسية');
    expect(screen.getByLabelText('اسم العنصر تواصل')).toHaveValue('تواصل');
    // «تواصل» opens the channel menu under the header, not a page: it is named as what it does.
    expect(screen.getByText('قائمة التواصل')).toBeInTheDocument();
    expect(call).toHaveBeenCalledWith('/manage/site-nav', 'GET', undefined, expect.any(AbortSignal));
    // A read on every render would wipe what he typed, so the panel asks once.
    expect(call.mock.calls.filter(([, method]) => (method ?? 'GET') === 'GET')).toHaveLength(1);
  });

  it('says the links could not be read instead of showing an empty bar', async () => {
    const call = stub(() => ({ ok: false, status: 500, data: {} }));
    render(<SiteNavSettingsPanel call={call} />);

    expect(await screen.findByText('مقدرتش أجيب روابط الناف بار. جرّب تحديث الصفحة.')).toBeInTheDocument();
    expect(screen.queryByLabelText('اسم العنصر الرئيسية')).not.toBeInTheDocument();
  });

  it('sends the order and the switches he set, and says the header took them', async () => {
    const call = stub(() => ({ ok: true, status: 200, data: { items: ITEMS } }));
    render(<SiteNavSettingsPanel call={call} />);
    await screen.findByLabelText('اسم العنصر الرئيسية');

    // «الأطباء» moves to the front, and «تواصل» goes back on.
    fireEvent.click(screen.getByRole('button', { name: 'قدّم الأطباء' }));
    fireEvent.click(screen.getAllByRole('checkbox')[2]);
    fireEvent.click(screen.getByRole('button', { name: 'احفظ ترتيب الناف بار' }));

    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('/manage/site-nav', 'PATCH', {
        items: [
          { id: 'doctors', label: 'الأطباء', enabled: true },
          { id: 'home', label: 'الرئيسية', enabled: true },
          { id: 'contact', label: 'تواصل', enabled: true },
        ],
      }),
    );
    expect(await screen.findByText('اتحفظ. الناف بار بقى بالترتيب ده على كل صفحات الموقع.')).toBeInTheDocument();
  });

  it('names the field the API refused rather than a generic failure', async () => {
    const call = stub(
      () => ({ ok: true, status: 200, data: { items: ITEMS } }),
      () => ({ ok: false, status: 400, data: { message: 'label too long' } }),
    );
    render(<SiteNavSettingsPanel call={call} />);
    await screen.findByLabelText('اسم العنصر الرئيسية');

    fireEvent.click(screen.getByRole('button', { name: 'احفظ ترتيب الناف بار' }));

    expect(
      await screen.findByText('فيه خانة مش مظبوطة: الاسم لازم يكون من حرف لـ ٢٤ حرف، وسيب عنصر واحد ظاهر على الأقل.'),
    ).toBeInTheDocument();
  });
});
