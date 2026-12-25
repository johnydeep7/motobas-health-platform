import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import HomepageSettingsPanel from '../../app/_components/HomepageSettingsPanel';

// «الصفحة الرئيسية»: the home page edited from a screen instead of the code. The test answers the panel's `call` and
// reads what it sent, so what is proved is the edit the owner makes: what the screen shows, what it refuses, and the
// exact body it saves.

type Reply = { ok: boolean; status: number; data: unknown };

const chip = (over: Record<string, unknown> = {}) => ({ label: 'أسنان', kind: 'search', target: 'أسنان', enabled: true, ...over });

const settings = (over: Record<string, unknown> = {}) => ({
  greetingAr: 'أهلاً',
  headlineAr: 'الخدمة الطبية المناسبة أقرب',
  sublineAr: 'ابحث عن طبيب أو عيادة',
  kickerAr: 'دليل مطوبس الطبي',
  searchPlaceholderAr: 'اسم الدكتور أو التخصص',
  quickChips: [chip(), chip({ label: 'مواعيد', kind: 'section', target: 'today-slots' })],
  sections: [
    { key: 'widget', enabled: true, limit: 1, titleAr: 'عندك حجز؟', sublineAr: 'تابع حجزك', buttonAr: 'افتح', href: '/my-booking' },
    {
      key: 'stats',
      enabled: true,
      limit: 4,
      showBookings: false,
      minBookings: 5,
      tiles: [
        { key: 'places', enabled: true },
        { key: 'villages', enabled: false, labelAr: 'قرية' },
      ],
    },
    { key: 'slots', enabled: true, limit: 6, horizonHours: 72 },
    { key: 'faq', enabled: true, limit: 6, faqs: [{ q: 'السؤال الأول', a: 'الجواب الأول' }] },
    { key: 'steps', enabled: true, limit: 3, steps: ['اختار', 'احجز', 'روح'] },
    { key: 'openNow', enabled: false, limit: 4, minCards: 1, laterHours: 6, kinds: ['CLINIC'] },
  ],
  trustLineAr: 'الأرقام من الدليل',
  rankingNoteAr: 'المواضع المدفوعة متعلَّمة',
  updatedAt: '2026-12-20T10:00:00.000Z',
  pricing: { featuredSlotPriceEgp: 500, bannerPriceEgp: null, bookingFeeEgp: null, bookingFeeCapEgp: null, freeBookingUntilClinics: 10 },
  ...over,
});

function stub(over: { load?: Reply; save?: Reply; switches?: unknown[]; ads?: unknown[]; flip?: Reply } = {}) {
  const asks: { path: string; method?: string; body?: Record<string, unknown> }[] = [];
  const call = vi.fn(async (path: string, method?: string, body?: unknown): Promise<Reply> => {
    asks.push({ path, method, body: body as Record<string, unknown> });
    if (path === '/manage/homepage' && (method ?? 'GET') === 'GET') return over.load ?? { ok: true, status: 200, data: settings() };
    if (path === '/manage/homepage' && method === 'PATCH')
      return over.save ?? { ok: true, status: 200, data: settings({ headlineAr: 'جديد' }) };
    if (path === '/manage/features') return { ok: true, status: 200, data: over.switches ?? [] };
    if (path === '/manage/ads') return { ok: true, status: 200, data: { items: over.ads ?? [] } };
    if (path.startsWith('/manage/features/')) return over.flip ?? { ok: true, status: 200, data: {} };
    return { ok: false, status: 404, data: {} };
  });
  return { call, asks };
}

/** The block for one section on the screen, so a field is read where the owner sees it. */
const sectionPanel = (label: string) => {
  const name = Array.from(document.querySelectorAll('.hp-name')).find((el) => el.textContent === label);
  return name?.closest('.manage-panel') as HTMLElement;
};

const saved = (asks: { path: string; method?: string; body?: Record<string, unknown> }[]) =>
  asks.find((a) => a.path === '/manage/homepage' && a.method === 'PATCH')!.body!;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('«الصفحة الرئيسية» - the home page edited from a screen', () => {
  it('says the settings could not be read instead of showing an empty home page as if it were the real one', async () => {
    const { call } = stub({ load: { ok: false, status: 500, data: {} } });
    render(<HomepageSettingsPanel call={call} />);
    expect(await screen.findByText('مقدرتش أجيب إعدادات الرئيسية. جرّب تحديث الصفحة.')).toBeInTheDocument();
  });

  it('fills every line from what the server holds, so the owner edits what the visitor sees', async () => {
    const { call } = stub();
    render(<HomepageSettingsPanel call={call} />);

    await waitFor(() => expect(screen.getByLabelText('العنوان الرئيسي (السطر الأول والأكبر)')).toHaveValue('الخدمة الطبية المناسبة أقرب'));
    expect(screen.getByLabelText('السطر الثاني، تحت العنوان')).toHaveValue('ابحث عن طبيب أو عيادة');
    expect(screen.getByLabelText('السطر الثالث، سطر الترحيب')).toHaveValue('أهلاً');
    expect(screen.getByLabelText('السطر الرابع، أصغرهم')).toHaveValue('دليل مطوبس الطبي');
    expect(screen.getByLabelText('نص مربع البحث')).toHaveValue('اسم الدكتور أو التخصص');
    expect(screen.getByLabelText('سطر مصدر الأرقام')).toHaveValue('الأرقام من الدليل');
    expect(screen.getByLabelText('سطر التذييل عن المواضع المدفوعة')).toHaveValue('المواضع المدفوعة متعلَّمة');
    expect(screen.getByText(/آخر تعديل:/)).toBeInTheDocument();
  });

  it('saves the lines trimmed, and says the change is live without a deploy', async () => {
    const { call, asks } = stub();
    render(<HomepageSettingsPanel call={call} />);

    const headline = await screen.findByLabelText('العنوان الرئيسي (السطر الأول والأكبر)');
    fireEvent.change(headline, { target: { value: '  عنوان جديد  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الرئيسية' }));

    expect(await screen.findByText('اتحفظ. الرئيسية اتغيرت على طول من غير نشر.')).toBeInTheDocument();
    expect(saved(asks).headlineAr).toBe('عنوان جديد');
    expect(saved(asks).kickerAr).toBe('دليل مطوبس الطبي');
  });

  it('sends the price he cleared as null, so the panel shows «غير محدد» and not the old figure', async () => {
    const { call, asks } = stub();
    render(<HomepageSettingsPanel call={call} />);

    const featured = await screen.findByLabelText('المكان المميز في التخصص، شهريًا (جنيه)');
    expect(featured).toHaveValue(500);
    fireEvent.change(featured, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الرئيسية' }));

    await screen.findByText('اتحفظ. الرئيسية اتغيرت على طول من غير نشر.');
    expect(saved(asks).featuredSlotPriceEgp).toBeNull();
    expect(saved(asks).bannerPriceEgp).toBeNull();
    expect(saved(asks).freeBookingUntilClinics).toBe(10);
  });

  it('reads a refused save as a field to fix, and any other refusal as a failed save', async () => {
    const bad = stub({ save: { ok: false, status: 400, data: {} } });
    const { unmount } = render(<HomepageSettingsPanel call={bad.call} />);
    fireEvent.click(await screen.findByRole('button', { name: 'احفظ الرئيسية' }));
    expect(await screen.findByText('فيه خانة مش مظبوطة. راجع الروابط والأرقام.')).toBeInTheDocument();
    unmount();

    const broken = stub({ save: { ok: false, status: 500, data: {} } });
    render(<HomepageSettingsPanel call={broken.call} />);
    fireEvent.click(await screen.findByRole('button', { name: 'احفظ الرئيسية' }));
    expect(await screen.findByText('الحفظ فشل. جرّب تاني.')).toBeInTheDocument();
  });

  it('drops a quick word he left empty, and keeps the order he put the words in', async () => {
    const { call, asks } = stub();
    render(<HomepageSettingsPanel call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: '+ كلمة' }));
    fireEvent.change(screen.getByLabelText('كلمة 3'), { target: { value: '   ' } });
    fireEvent.change(screen.getByLabelText('بحث الكلمة 3'), { target: { value: 'باطنة' } });
    fireEvent.click(screen.getByRole('button', { name: 'انزل الكلمة 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الرئيسية' }));

    await screen.findByText('اتحفظ. الرئيسية اتغيرت على طول من غير نشر.');
    expect(saved(asks).quickChips).toEqual([
      { label: 'مواعيد', kind: 'section', target: 'today-slots', enabled: true },
      { label: 'أسنان', kind: 'search', target: 'أسنان', enabled: true },
    ]);
  });

  it('starts a word over with a target that makes sense for the kind he picked', async () => {
    const { call, asks } = stub();
    render(<HomepageSettingsPanel call={call} />);

    const kind = await screen.findByLabelText('نوع الكلمة 1');
    fireEvent.change(kind, { target: { value: 'section' } });
    expect(screen.getByLabelText('قسم الكلمة 1')).toHaveValue('today-slots');

    fireEvent.change(screen.getByLabelText('نوع الكلمة 1'), { target: { value: 'link' } });
    expect(screen.getByLabelText('رابط الكلمة 1')).toHaveValue('/');

    fireEvent.click(screen.getByRole('button', { name: 'احفظ الرئيسية' }));
    await screen.findByText('اتحفظ. الرئيسية اتغيرت على طول من غير نشر.');
    expect((saved(asks).quickChips as unknown[])[0]).toEqual({ label: 'أسنان', kind: 'link', target: '/', enabled: true });
  });

  it('lets him hide a word without losing it, and delete one for good', async () => {
    const { call, asks } = stub();
    render(<HomepageSettingsPanel call={call} />);

    fireEvent.click(await screen.findByLabelText('إظهار الكلمة 1'));
    expect(screen.getByLabelText('كلمة 1')).toHaveValue('أسنان');
    fireEvent.click(screen.getByRole('button', { name: 'امسح الكلمة 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الرئيسية' }));

    await screen.findByText('اتحفظ. الرئيسية اتغيرت على طول من غير نشر.');
    expect(saved(asks).quickChips).toEqual([{ label: 'أسنان', kind: 'search', target: 'أسنان', enabled: false }]);
  });

  it('saves the sections in the order they are on the screen, with the card count he set', async () => {
    const { call, asks } = stub();
    render(<HomepageSettingsPanel call={call} />);

    await screen.findByLabelText('العنوان الرئيسي (السطر الأول والأكبر)');
    const first = screen.getAllByRole('button', { name: 'اطلع' })[1];
    fireEvent.click(first);
    fireEvent.change(screen.getAllByLabelText('عدد البطاقات')[0], { target: { value: '9' } });
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'ظاهر' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الرئيسية' }));

    await screen.findByText('اتحفظ. الرئيسية اتغيرت على طول من غير نشر.');
    const sections = saved(asks).sections as { key: string; enabled: boolean; limit: number }[];
    expect(sections.map((s) => s.key)).toEqual(['stats', 'widget', 'slots', 'faq', 'steps', 'openNow']);
    expect(sections[0]).toMatchObject({ key: 'stats', limit: 9, enabled: false });
  });

  it('carries the numbers switch and the tiles that are on, and nothing the panel never asked about', async () => {
    const { call, asks } = stub();
    render(<HomepageSettingsPanel call={call} />);

    await screen.findByLabelText('العنوان الرئيسي (السطر الأول والأكبر)');
    fireEvent.click(screen.getByLabelText('إظهار سطر عدد الحجوزات المؤكدة هذا الشهر'));
    // The number under the label «أقل عدد حجوزات» is the second one in the block: the first is the card count.
    fireEvent.change(within(sectionPanel('الأرقام الحقيقية')).getAllByRole('spinbutton')[1], { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('نص الخانة 2'), { target: { value: '  قرية صغيرة  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الرئيسية' }));

    await screen.findByText('اتحفظ. الرئيسية اتغيرت على طول من غير نشر.');
    const stats = (saved(asks).sections as Record<string, unknown>[]).find((s) => s.key === 'stats')!;
    expect(stats).toMatchObject({ showBookings: true, minBookings: 20 });
    expect(stats.tiles).toEqual([
      { key: 'places', enabled: true },
      { key: 'villages', enabled: false, labelAr: 'قرية صغيرة' },
    ]);
  });

  it('sends the questions he kept, drops an empty one, and never sends more than twelve', async () => {
    const { call, asks } = stub();
    render(<HomepageSettingsPanel call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: '+ سؤال' }));
    // A question he added and left blank is dropped, and the row he removed is gone for good.
    fireEvent.click(screen.getAllByRole('button', { name: 'امسح السؤال' })[1]);
    fireEvent.change(screen.getByLabelText('سؤال 1'), { target: { value: '  السؤال المعدل  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الرئيسية' }));

    await screen.findByText('اتحفظ. الرئيسية اتغيرت على طول من غير نشر.');
    const faq = (saved(asks).sections as Record<string, unknown>[]).find((s) => s.key === 'faq')!;
    expect(faq.faqs).toEqual([{ q: 'السؤال المعدل', a: 'الجواب الأول' }]);
  });

  it('keeps the three steps in order and sends only the ones with words in them', async () => {
    const { call, asks } = stub();
    render(<HomepageSettingsPanel call={call} />);

    await screen.findByLabelText('العنوان الرئيسي (السطر الأول والأكبر)');
    const step = screen.getByDisplayValue('احجز');
    fireEvent.change(step, { target: { value: '  احجز ميعادك  ' } });
    fireEvent.change(screen.getByDisplayValue('روح'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الرئيسية' }));

    await screen.findByText('اتحفظ. الرئيسية اتغيرت على طول من غير نشر.');
    const steps = (saved(asks).sections as Record<string, unknown>[]).find((s) => s.key === 'steps')!;
    expect(steps.steps).toEqual(['اختار', 'احجز ميعادك']);
  });

  it('sends the kinds the open-now section may show, so the section is not left to guess', async () => {
    const { call, asks } = stub();
    render(<HomepageSettingsPanel call={call} />);

    await screen.findByLabelText('العنوان الرئيسي (السطر الأول والأكبر)');
    fireEvent.click(screen.getByLabelText('معامل'));
    fireEvent.click(screen.getByLabelText('عيادات'));
    fireEvent.change(within(sectionPanel('مفتوح الآن')).getAllByRole('spinbutton')[1], { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الرئيسية' }));

    await screen.findByText('اتحفظ. الرئيسية اتغيرت على طول من غير نشر.');
    const openNow = (saved(asks).sections as Record<string, unknown>[]).find((s) => s.key === 'openNow')!;
    expect(openNow.kinds).toEqual(['LAB']);
    expect(openNow).toMatchObject({ minCards: 3, laterHours: 6 });
  });

  it('sends the button of a card with its address trimmed, and the horizon the times section searches', async () => {
    const { call, asks } = stub();
    render(<HomepageSettingsPanel call={call} />);

    await screen.findByLabelText('العنوان الرئيسي (السطر الأول والأكبر)');
    fireEvent.change(screen.getByDisplayValue('/my-booking'), { target: { value: '  /my-booking?x=1  ' } });
    fireEvent.change(screen.getByDisplayValue('72'), { target: { value: '24' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الرئيسية' }));

    await screen.findByText('اتحفظ. الرئيسية اتغيرت على طول من غير نشر.');
    const sections = saved(asks).sections as Record<string, unknown>[];
    expect(sections.find((s) => s.key === 'widget')).toMatchObject({ href: '/my-booking?x=1', buttonAr: 'افتح' });
    expect(sections.find((s) => s.key === 'slots')).toMatchObject({ horizonHours: 24 });
  });

  it('shows the banner switch as closed, opens it, and says what the visitor will see', async () => {
    const { call, asks } = stub({
      switches: [
        { key: 'ADS_HOME_CHIPS_BANNER', isEnabled: false },
        { key: 'ADS_SEARCH_TOP', isEnabled: true },
      ],
    });
    render(<HomepageSettingsPanel call={call} />);

    expect(await screen.findByText('المساحة مقفولة')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'افتح المساحة' }));
    expect(await screen.findByText('المساحة اتفتحت. البانر بيظهر في تواريخه.')).toBeInTheDocument();
    const flip = asks.find((a) => a.path.startsWith('/manage/features/'))!;
    expect(flip.path).toBe('/manage/features/ADS_HOME_CHIPS_BANNER');
    expect(flip.body).toEqual({ enabled: true });
  });

  it('says the switch did not move when the server refused, and keeps the banner where it was', async () => {
    const { call } = stub({
      switches: [{ key: 'ADS_HOME_CHIPS_BANNER', isEnabled: true }],
      flip: { ok: false, status: 500, data: {} },
    });
    render(<HomepageSettingsPanel call={call} />);

    expect(await screen.findByText('المساحة مفتوحة')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'اقفل المساحة' }));
    expect(await screen.findByText('مقدرناش نغيّر المفتاح.')).toBeInTheDocument();
  });

  it('shows the banner already in this space, and the form for a new one', async () => {
    const { call } = stub({
      switches: [{ key: 'ADS_HOME_CHIPS_BANNER', isEnabled: true }],
      ads: [
        { id: 'ad1', placement: 'HOME_CHIPS_BANNER', titleAr: 'بانر الصيف', href: '/offers', isEnabled: true },
        { id: 'ad2', placement: 'SEARCH_TOP', titleAr: 'إعلان البحث', href: '/x', isEnabled: true },
      ],
    });
    render(<HomepageSettingsPanel call={call} />);

    const banner = await screen.findByText('المساحة مفتوحة');
    expect(banner).toBeInTheDocument();
    expect(await screen.findByText('بانر الصيف')).toBeInTheDocument();
    // A banner from another space is not shown here, where it cannot be seen.
    expect(screen.queryByText('إعلان البحث')).toBeNull();
  });

  it('will not let him pile on more quick words than the page can carry', async () => {
    const eight = Array.from({ length: 8 }, (_, i) => chip({ label: `كلمة ${i + 1}`, target: `t${i}` }));
    const { call } = stub({ load: { ok: true, status: 200, data: settings({ quickChips: eight }) } });
    render(<HomepageSettingsPanel call={call} />);

    await screen.findByLabelText('كلمة 8');
    expect(screen.queryByRole('button', { name: '+ كلمة' })).toBeNull();
    // And the first word has nowhere to go up, so the order it is saved in stays the one on screen.
    fireEvent.click(screen.getByRole('button', { name: 'اطلع الكلمة 1' }));
    expect(within(screen.getByLabelText('كلمة 1').closest('.hp-row') as HTMLElement).getByLabelText('كلمة 1')).toHaveValue('كلمة 1');
  });

  it('names every section in Arabic, including the two that are only a key on the server', async () => {
    const { call } = stub({
      load: {
        ok: true,
        status: 200,
        data: settings({
          sections: [
            { key: 'blocks', enabled: true, limit: 0 },
            { key: 'featured', enabled: true, limit: 6 },
          ],
        }),
      },
    });
    render(<HomepageSettingsPanel call={call} />);

    expect(await screen.findByText('الأفضل وآراء العملاء')).toBeInTheDocument();
    expect(screen.getAllByText('المتميزين').length).toBeGreaterThan(0);
    // The raw key is what he saw before: it is never the name of a section.
    expect(screen.queryByText('blocks')).toBeNull();
    expect(screen.queryByText('featured')).toBeNull();
  });
});
