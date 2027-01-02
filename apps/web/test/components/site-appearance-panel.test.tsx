import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import SiteAppearancePanel from '../../app/_components/SiteAppearancePanel';

// «الشكل والهوية»: the site's colours and its logo, written by the owner. Every colour the panel shows is a surface he
// can see, the ratio beside it is the measured contrast, and «الأصلي» puts one back. The panel talks to the platform
// through the `call` it is given, so a test answers it and reads exactly what it sent.

type Reply = { ok: boolean; status: number; data: unknown };

const KEYS = ['brandColor', 'brandDarkColor', 'accentColor', 'pageColor', 'bandColor', 'gradientStart', 'gradientEnd'];

const defaults = {
  brandColor: '#0F766E',
  brandDarkColor: '#0B4F4A',
  accentColor: '#C08A2E',
  pageColor: '#FFFFFF',
  bandColor: '#F1F5F4',
  gradientStart: '#0F766E',
  gradientEnd: '#0B4F4A',
  logoUrl: null,
};

const appearance = (over: Record<string, unknown> = {}) => ({
  ...defaults,
  brandColor: '#115E59',
  contrast: [
    { key: 'brandColor', against: '#FFFFFF', ratio: 4.9, min: 4.5 },
    { key: 'accentColor', against: '#FFFFFF', ratio: 3.1, min: 4.5 },
  ],
  ...over,
});

function stub(opts: { get?: Reply; patch?: (body: unknown) => Reply } = {}) {
  const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
  const call = vi.fn(async (path: string, method = 'GET', body?: unknown): Promise<Reply> => {
    if (method === 'GET') return opts.get ?? { ok: true, status: 200, data: appearance({ defaults }) };
    writes.push({ path, method, body: (body ?? {}) as Record<string, unknown> });
    return opts.patch?.(body) ?? { ok: true, status: 200, data: appearance({ defaults }) };
  });
  return { call, writes };
}

describe('«الشكل والهوية» - what the owner sees', () => {
  it('shows every colour with what it paints, its value, and the measured contrast', async () => {
    const { call } = stub();
    render(<SiteAppearancePanel call={call} />);

    expect(await screen.findByText('اللون الأساسي: الأزرار والروابط والعلامة.')).toBeInTheDocument();
    expect(screen.getByText('الغامق منه: العناوين والجراديانت.')).toBeInTheDocument();
    expect(screen.getByText('لون الأكشن الواحد: «احجز موعدًا» و«ابحث».')).toBeInTheDocument();
    expect(screen.getByText('خلفية كل الصفحات.')).toBeInTheDocument();
    expect(screen.getByText('الشريط اللي بيقف عليه عنوان كل قسم.')).toBeInTheDocument();
    expect(screen.getByText('أول لون في الهيرو والفوتر والأرقام.')).toBeInTheDocument();
    expect(screen.getByText('آخر لون في الجراديانت.')).toBeInTheDocument();

    // The value the site is using now, in the field he would type in.
    expect(screen.getByLabelText('قيمة brandColor')).toHaveValue('#115E59');
    expect(screen.getByLabelText('قيمة accentColor')).toHaveValue('#C08A2E');
    // The ratio is measured and printed beside the colour it belongs to.
    expect(screen.getByText('4.9:1')).toBeInTheDocument();
    expect(screen.getByText('3.1:1')).toBeInTheDocument();
    expect(call).toHaveBeenCalledWith('/manage/site-appearance', 'GET', undefined, expect.any(AbortSignal));
  });

  it('says the colours could not be read, and offers no form to edit', async () => {
    const { call } = stub({ get: { ok: false, status: 500, data: {} } });
    render(<SiteAppearancePanel call={call} />);

    expect(await screen.findByText('مقدرتش أجيب ألوان الموقع. جرّب تحديث الصفحة.')).toBeInTheDocument();
    expect(screen.queryByLabelText('قيمة brandColor')).not.toBeInTheDocument();
  });

  it('shows the logo field, and says what an empty one means', async () => {
    const { call } = stub({ get: { ok: true, status: 200, data: appearance({ defaults, logoUrl: 'https://cdn.test/logo.png' }) } });
    render(<SiteAppearancePanel call={call} />);

    expect(await screen.findByLabelText(/رابط الشعار/)).toHaveValue('https://cdn.test/logo.png');
    expect(screen.getByText(/لو سيبه فاضي، العلامة المرسومة في الكود هي اللي تظهر/)).toBeInTheDocument();
  });
});

describe('«الشكل والهوية» - changing a colour', () => {
  it('offers «الأصلي» only for a colour that was changed, and puts that one back', async () => {
    const { call } = stub();
    render(<SiteAppearancePanel call={call} />);
    await screen.findByLabelText('قيمة brandColor');

    // brandColor differs from the default, accentColor does not: one button, on the changed row.
    const buttons = screen.getAllByRole('button', { name: 'الأصلي' });
    expect(buttons).toHaveLength(1);

    fireEvent.click(buttons[0]);
    expect(screen.getByLabelText('قيمة brandColor')).toHaveValue('#0F766E');
    expect(screen.queryByRole('button', { name: 'الأصلي' })).not.toBeInTheDocument();
  });

  it('sends every colour and the logo in one save, and says the site took them', async () => {
    const { call, writes } = stub();
    render(<SiteAppearancePanel call={call} />);
    await screen.findByLabelText('قيمة brandColor');

    fireEvent.change(screen.getByLabelText('قيمة pageColor'), { target: { value: '#fafafa' } });
    fireEvent.change(screen.getByLabelText(/رابط الشعار/), { target: { value: 'https://cdn.test/logo.png' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الشكل' }));

    expect(await screen.findByText('اتحفظ. الألوان بقت على كل صفحات الموقع، من غير deploy.')).toBeInTheDocument();
    expect(writes).toHaveLength(1);
    expect(writes[0].path).toBe('/manage/site-appearance');
    expect(writes[0].method).toBe('PATCH');
    // The value he typed is upper-cased, the way the API stores it.
    expect(writes[0].body).toMatchObject({
      brandColor: '#115E59',
      pageColor: '#FAFAFA',
      logoUrl: 'https://cdn.test/logo.png',
    });
    expect(Object.keys(writes[0].body).sort()).toEqual([...KEYS, 'logoUrl'].sort());
  });

  it('sends an empty logo as an empty string, not as nothing', async () => {
    const { call, writes } = stub({ get: { ok: true, status: 200, data: appearance({ defaults, logoUrl: 'https://cdn.test/logo.png' }) } });
    render(<SiteAppearancePanel call={call} />);
    const logo = await screen.findByLabelText(/رابط الشعار/);

    fireEvent.change(logo, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الشكل' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body.logoUrl).toBe('');
  });

  it('shows the message the API gave when a colour is refused', async () => {
    const { call } = stub({
      patch: () => ({ ok: false, status: 400, data: { message: ['اللون الأساسي مش مقروء على الخلفية.'] } }),
    });
    render(<SiteAppearancePanel call={call} />);
    await screen.findByLabelText('قيمة brandColor');

    fireEvent.click(screen.getByRole('button', { name: 'احفظ الشكل' }));

    expect(await screen.findByText('اللون الأساسي مش مقروء على الخلفية.')).toBeInTheDocument();
    expect(screen.queryByText(/اتحفظ/)).not.toBeInTheDocument();
  });

  it('says the save failed when the API refuses without saying why', async () => {
    const { call } = stub({ patch: () => ({ ok: false, status: 500, data: {} }) });
    render(<SiteAppearancePanel call={call} />);
    await screen.findByLabelText('قيمة brandColor');

    fireEvent.click(screen.getByRole('button', { name: 'احفظ الشكل' }));

    expect(await screen.findByText('الحفظ فشل. جرّب تاني.')).toBeInTheDocument();
  });

  it('takes the colours and the new ratios the API sends back, so the panel shows what the site now uses', async () => {
    const { call } = stub({
      patch: () => ({
        ok: true,
        status: 200,
        data: appearance({
          defaults,
          brandColor: '#0E7490',
          contrast: [{ key: 'brandColor', against: '#FFFFFF', ratio: 5.4, min: 4.5 }],
        }),
      }),
    });
    render(<SiteAppearancePanel call={call} />);
    await screen.findByLabelText('قيمة brandColor');

    fireEvent.click(screen.getByRole('button', { name: 'احفظ الشكل' }));

    await waitFor(() => expect(screen.getByLabelText('قيمة brandColor')).toHaveValue('#0E7490'));
    expect(screen.getByText('5.4:1')).toBeInTheDocument();
    // The old ratio for the other colour is gone: the panel shows what came back, not what it had.
    expect(screen.queryByText('3.1:1')).not.toBeInTheDocument();
  });
});
