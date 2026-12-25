import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import GrowthPanel from '../../app/_components/GrowthPanel';

// «المفاتيح والمساحات»: every switch this release added, and the ad spaces those switches turn on. The panel talks to
// the platform through the `call` it is given, so a test answers it and reads exactly what it sent.
//
// The picture is really shrunk here, the way a phone does it: a stand-in for the decoded image and a canvas that hands
// back a JPEG, so the test sees the two copies the panel sends and their sizes. jsdom draws nothing on its own.
const BITMAP = { width: 2400, height: 600, close: () => {} };

beforeEach(() => {
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => BITMAP),
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillStyle: '',
    fillRect: () => {},
    drawImage: () => {},
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,AAAA');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Reply = { ok: boolean; status: number; data: unknown };
type SwitchRow = { key: string; labelAr: string; descriptionAr: string; isEnabled: boolean; updatedAt: string | null };

const switchRow = (over: Partial<SwitchRow> = {}): SwitchRow => ({
  key: 'ADS_SEARCH_TOP',
  labelAr: 'إعلان فوق نتائج البحث',
  descriptionAr: 'مساحة إعلان واحدة فوق نتائج البحث.',
  isEnabled: false,
  updatedAt: null,
  ...over,
});

const ad = (over: Record<string, unknown> = {}) => ({
  id: 'ad1',
  placement: 'HOME_BANNER',
  titleAr: 'بانر العروض',
  linkUrl: 'https://example.test/offer',
  imageUrl: '/public/ads/ad1/image',
  width: 1200,
  height: 300,
  smallUrl: '/public/ads/ad1/image?size=small',
  startsOn: null,
  endsOn: null,
  isActive: true,
  position: 1,
  byteSize: 90000,
  ...over,
});

function stub(opts: { switches?: SwitchRow[]; ads?: Record<string, unknown>[]; failAds?: boolean } = {}) {
  const switches = (opts.switches ?? [switchRow()]).map((s) => ({ ...s }));
  const ads = (opts.ads ?? [ad()]).map((a) => ({ ...a }));
  const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
  const call = vi.fn(async (path: string, method = 'GET', body?: unknown): Promise<Reply> => {
    if (method === 'GET') {
      // Copies, so the panel never holds the same object the stub goes on to change.
      if (path === '/manage/features') return { ok: true, status: 200, data: switches.map((s) => ({ ...s })) };
      return { ok: true, status: 200, data: { items: ads.map((a) => ({ ...a })) } };
    }
    writes.push({ path, method, body: (body ?? {}) as Record<string, unknown> });
    if (path.startsWith('/manage/features/')) {
      const row = switches.find((s) => s.key === path.split('/').pop());
      if (row) row.isEnabled = Boolean((body as { enabled?: boolean }).enabled);
      return { ok: true, status: 200, data: {} };
    }
    if (opts.failAds) return { ok: false, status: 500, data: {} };
    if (method === 'PATCH') {
      const row = ads.find((a) => a.id === path.split('/').pop());
      if (row) Object.assign(row, body as Record<string, unknown>);
      return { ok: true, status: 200, data: {} };
    }
    if (method === 'DELETE') {
      const at = ads.findIndex((a) => a.id === path.split('/').pop());
      if (at >= 0) ads.splice(at, 1);
      return { ok: true, status: 200, data: {} };
    }
    return { ok: true, status: 200, data: {} };
  });
  return { call, writes };
}

describe('«المفاتيح والمساحات» - the switches', () => {
  it('shows each switch with what it does and whether it is open or closed', async () => {
    const { call } = stub({
      switches: [
        switchRow(),
        switchRow({ key: 'ADS_HOME_BANNER', labelAr: 'بانر داخل الأقسام', descriptionAr: 'بانر بين أقسام الصفحة.', isEnabled: true }),
      ],
    });
    render(<GrowthPanel call={call} />);

    expect(await screen.findByText('إعلان فوق نتائج البحث')).toBeInTheDocument();
    expect(screen.getByText('مساحة إعلان واحدة فوق نتائج البحث.')).toBeInTheDocument();
    expect(screen.getByText('مقفول')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'افتحه' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'اقفله' })).toBeInTheDocument();
    expect(screen.getByText('مفتوح')).toBeInTheDocument();
  });

  it('opens a closed switch, says so, and shows the new state', async () => {
    const { call, writes } = stub();
    render(<GrowthPanel call={call} />);
    await screen.findByText('إعلان فوق نتائج البحث');

    fireEvent.click(screen.getByRole('button', { name: 'افتحه' }));

    expect(await screen.findByText('اتفتح: إعلان فوق نتائج البحث.')).toBeInTheDocument();
    expect(writes).toEqual([{ path: '/manage/features/ADS_SEARCH_TOP', method: 'PATCH', body: { enabled: true } }]);
    expect(screen.getByRole('button', { name: 'اقفله' })).toBeInTheDocument();
    expect(screen.getByText('مفتوح')).toBeInTheDocument();
  });

  it('closes an open switch and says the site went back to what it was', async () => {
    const { call, writes } = stub({ switches: [switchRow({ isEnabled: true })] });
    render(<GrowthPanel call={call} />);
    await screen.findByText('إعلان فوق نتائج البحث');

    fireEvent.click(screen.getByRole('button', { name: 'اقفله' }));

    expect(await screen.findByText('اتقفل: إعلان فوق نتائج البحث. الموقع رجع زي ما كان.')).toBeInTheDocument();
    expect(writes[0].body).toEqual({ enabled: false });
  });

  it('says a switch could not be changed instead of showing the wrong state', async () => {
    const call = vi.fn(async (path: string, method = 'GET'): Promise<Reply> => {
      if (method === 'GET') return { ok: true, status: 200, data: path === '/manage/features' ? [switchRow()] : { items: [] } };
      return { ok: false, status: 500, data: {} };
    });
    render(<GrowthPanel call={call} />);
    await screen.findByText('إعلان فوق نتائج البحث');

    fireEvent.click(screen.getByRole('button', { name: 'افتحه' }));

    expect(await screen.findByText('مقدرناش نغيّر المفتاح.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'افتحه' })).toBeInTheDocument();
  });
});

describe('«المفاتيح والمساحات» - the ad spaces', () => {
  it('says for each space whether its switch is open, and which ads are in it', async () => {
    const { call } = stub({
      switches: [switchRow({ key: 'ADS_HOME_BANNER', labelAr: 'بانر داخل الأقسام', isEnabled: true })],
    });
    render(<GrowthPanel call={call} />);

    expect(await screen.findByText('بانر العروض')).toBeInTheDocument();
    // Three spaces, one switch open: the two others say they are closed.
    expect(screen.getAllByText('المفتاح مقفول')).toHaveLength(2);
    expect(screen.getAllByText('المفتاح مفتوح')).toHaveLength(1);

    const row = screen.getByText('بانر العروض').closest('.ad-admin-row') as HTMLElement;
    expect(row).toHaveTextContent('https://example.test/offer');
    expect(row).toHaveTextContent('من غير تاريخ بداية · من غير تاريخ نهاية · شغال');
    // The picture comes from the site's own origin, never the API port.
    expect(within(row).getByRole('img', { name: 'بانر العروض' })).toHaveAttribute('src', '/api/v1/public/ads/ad1/image?size=small');
  });

  it('shows the dates an ad runs between, and that it is stopped', async () => {
    const { call } = stub({ ads: [ad({ startsOn: '2026-12-01', endsOn: '2026-12-31', isActive: false })] });
    render(<GrowthPanel call={call} />);

    const row = (await screen.findByText('بانر العروض')).closest('.ad-admin-row') as HTMLElement;
    expect(row).toHaveTextContent('من 2026-12-01 · لحد 2026-12-31 · موقوف');
    expect(within(row).getByRole('button', { name: 'شغّله' })).toBeInTheDocument();
  });

  it('stops a running ad and starts a stopped one', async () => {
    const { call, writes } = stub();
    render(<GrowthPanel call={call} />);
    await screen.findByText('بانر العروض');

    fireEvent.click(screen.getByRole('button', { name: 'وقفه' }));

    expect(await screen.findByText('اتحفظ.')).toBeInTheDocument();
    expect(writes).toEqual([{ path: '/manage/ads/ad1', method: 'PATCH', body: { isActive: false } }]);
    expect(screen.getByRole('button', { name: 'شغّله' })).toBeInTheDocument();
  });

  it('edits the title and the link of an ad, sending an empty date as no date', async () => {
    const { call, writes } = stub();
    render(<GrowthPanel call={call} />);
    await screen.findByText('بانر العروض');

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    const form = screen.getByRole('button', { name: 'احفظ' }).closest('.ad-edit') as HTMLElement;
    fireEvent.change(within(form).getByLabelText('العنوان'), { target: { value: 'عرض الشتاء' } });
    fireEvent.change(within(form).getByLabelText('اللينك'), { target: { value: 'https://example.test/winter' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    expect(await screen.findByText('اتحفظ.')).toBeInTheDocument();
    expect(writes[0]).toEqual({
      path: '/manage/ads/ad1',
      method: 'PATCH',
      body: { titleAr: 'عرض الشتاء', linkUrl: 'https://example.test/winter', startsOn: null, endsOn: null },
    });
    // The editor closes once the change landed.
    expect(screen.queryByRole('button', { name: 'احفظ' })).not.toBeInTheDocument();
  });

  it('closes the editor without saving when «إلغاء» is pressed', async () => {
    const { call, writes } = stub();
    render(<GrowthPanel call={call} />);
    await screen.findByText('بانر العروض');

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));

    expect(screen.queryByRole('button', { name: 'احفظ' })).not.toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('refuses to delete an ad without a reason, then deletes it with one', async () => {
    const { call, writes } = stub();
    render(<GrowthPanel call={call} />);
    await screen.findByText('بانر العروض');

    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    expect(await screen.findByText('اكتب سبب الحذف (5 حروف على الأقل).')).toBeInTheDocument();
    expect(writes).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: '  العرض خلص  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));

    expect(await screen.findByText('اتحذف الإعلان.')).toBeInTheDocument();
    expect(writes).toEqual([{ path: '/manage/ads/ad1', method: 'DELETE', body: { reason: 'العرض خلص' } }]);
  });

  it('says so when the API refuses to save or delete an ad', async () => {
    const { call } = stub({ failAds: true });
    render(<GrowthPanel call={call} />);
    await screen.findByText('بانر العروض');

    fireEvent.click(screen.getByRole('button', { name: 'وقفه' }));
    expect(await screen.findByText('مقدرناش نحفظ التعديل.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'العرض خلص' } });
    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    expect(await screen.findByText('مقدرناش نحذف.')).toBeInTheDocument();
  });
});

describe('«المفاتيح والمساحات» - a new ad', () => {
  it('will not save before it has a picture, and says what is missing', async () => {
    const { call, writes } = stub();
    render(<GrowthPanel call={call} />);
    await screen.findByText('بانر العروض');

    // One form per space; the middle one is the home banner.
    fireEvent.click(screen.getAllByRole('button', { name: 'إعلان جديد في المساحة دي' })[1]);
    const save = screen.getByRole('button', { name: 'احفظ الإعلان' });
    expect(save).toBeDisabled();

    fireEvent.change(screen.getByLabelText('عنوان الإعلان'), { target: { value: 'عرض الشتاء' } });
    fireEvent.change(screen.getByLabelText(/اللينك \(يبدأ بـ https\)/), { target: { value: 'https://example.test/winter' } });
    expect(save).toBeEnabled();
    fireEvent.click(save);

    expect(await screen.findByText('اختار صورة الإعلان الأول.')).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('says so when the picture cannot be read', async () => {
    // A browser with no canvas: the picture cannot be made smaller, so nothing is sent.
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    const { call } = stub();
    render(<GrowthPanel call={call} />);
    await screen.findByText('بانر العروض');

    fireEvent.click(screen.getAllByRole('button', { name: 'إعلان جديد في المساحة دي' })[1]);
    fireEvent.change(screen.getByLabelText('الصورة'), {
      target: { files: [new File(['x'], 'ad.png', { type: 'image/png' })] },
    });

    expect(await screen.findByText('مش قادرين نقرأ الصورة دي.')).toBeInTheDocument();
  });

  it('sends the picture, the link and the space it belongs to, then closes and says it landed', async () => {
    const { call, writes } = stub();
    render(<GrowthPanel call={call} />);
    await screen.findByText('بانر العروض');

    fireEvent.click(screen.getAllByRole('button', { name: 'إعلان جديد في المساحة دي' })[1]);
    fireEvent.change(screen.getByLabelText('عنوان الإعلان'), { target: { value: 'عرض الشتاء' } });
    fireEvent.change(screen.getByLabelText(/اللينك \(يبدأ بـ https\)/), { target: { value: 'https://example.test/winter' } });
    fireEvent.change(screen.getByLabelText('الصورة'), {
      target: { files: [new File(['x'], 'ad.png', { type: 'image/png' })] },
    });

    // Both copies are made before anything is sent: the page one and the small one a card shows.
    await waitFor(() => expect(screen.getByText(/الصورة اتجهزت/)).toHaveTextContent('الصورة اتجهزت: 1400×350 · نسخة الموبايل 640×160'));
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الإعلان' }));

    expect(await screen.findByText('اتحفظ الإعلان. هيظهر بس لو مفتاح المساحة دي مفتوح.')).toBeInTheDocument();
    expect(writes).toEqual([
      {
        path: '/manage/ads',
        method: 'POST',
        body: {
          placement: 'HOME_BANNER',
          titleAr: 'عرض الشتاء',
          linkUrl: 'https://example.test/winter',
          startsOn: null,
          endsOn: null,
          image: { data: 'AAAA', mimeType: 'image/jpeg', width: 1400, height: 350 },
          small: { data: 'AAAA', mimeType: 'image/jpeg', width: 640, height: 160 },
        },
      },
    ]);
    // The form closes and comes back empty.
    expect(screen.queryByLabelText('عنوان الإعلان')).not.toBeInTheDocument();
  });

  it('says the ad was not saved when the API refuses it', async () => {
    const { call } = stub({ failAds: true });
    render(<GrowthPanel call={call} />);
    await screen.findByText('بانر العروض');

    fireEvent.click(screen.getAllByRole('button', { name: 'إعلان جديد في المساحة دي' })[1]);
    fireEvent.change(screen.getByLabelText('عنوان الإعلان'), { target: { value: 'عرض الشتاء' } });
    fireEvent.change(screen.getByLabelText(/اللينك \(يبدأ بـ https\)/), { target: { value: 'https://example.test/winter' } });
    fireEvent.change(screen.getByLabelText('الصورة'), {
      target: { files: [new File(['x'], 'ad.png', { type: 'image/png' })] },
    });
    await waitFor(() => expect(screen.getByText(/الصورة اتجهزت/)).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الإعلان' }));

    expect(await screen.findByText('مقدرناش نحفظ الإعلان. اتأكد من العنوان واللينك والصورة.')).toBeInTheDocument();
    // What was typed stays, so nothing has to be redone.
    expect(screen.getByLabelText('عنوان الإعلان')).toHaveValue('عرض الشتاء');
  });

  it('closes an empty form on «إلغاء»', async () => {
    const { call, writes } = stub();
    render(<GrowthPanel call={call} />);
    await screen.findByText('بانر العروض');

    fireEvent.click(screen.getAllByRole('button', { name: 'إعلان جديد في المساحة دي' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));

    expect(screen.queryByLabelText('عنوان الإعلان')).not.toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });
});
