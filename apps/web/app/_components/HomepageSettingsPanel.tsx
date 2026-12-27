'use client';

import { useCallback, useEffect, useState } from 'react';
import { CHIP_SECTIONS, MAX_CHIPS, type QuickChipKind } from '../_lib/homepage';
import { AdForm, AdRowView, PLACEMENT_SWITCH, type AdRow } from './GrowthPanel';

/**
 * The home page, edited here instead of in the code.
 *
 * Everything the proposal says he controls lives on this screen: the two lines at the top, the search box's placeholder,
 * the quick words under it, the order of the sections, which sections show and how many cards each one carries, the
 * three steps, the «اعرف دورك» card, the strip for clinics, the transparency line in the footer, and the fewest
 * bookings before a booking figure may appear.
 *
 * A field he clears falls back to the approved wording rather than emptying the page, and the section list saves in the
 * order it is on screen, which is the order the page draws.
 */
/**
 * One quick word under the search box. The kind is the part that was missing: it is what tells a word that jumps to a
 * section of this page from a word that runs a search, and it is why the panel can offer real choices instead of asking
 * him to remember an address.
 */
type Chip = { label: string; kind: QuickChipKind; target: string; enabled: boolean };
type Tile = { key: string; enabled: boolean; labelAr?: string };
type Faq = { q: string; a: string };
type Section = {
  key: string;
  enabled: boolean;
  limit: number;
  minCards?: number;
  minBookings?: number;
  showBookings?: boolean;
  laterHours?: number;
  horizonHours?: number;
  kinds?: string[];
  tiles?: Tile[];
  faqs?: Faq[];
  steps?: string[];
  /** «تحدي الشهر»: which figure the bar counts, the goal it fills towards, and the floor below which it stays off. */
  metric?: string;
  target?: number;
  minValue?: number;
  unitAr?: string;
  titleAr?: string;
  sublineAr?: string;
  hintAr?: string;
  buttonAr?: string;
  href?: string;
};
/** What he asks for a paid placement. Null is a real value: no price is set, and the panel says so. */
type Pricing = {
  featuredSlotPriceEgp: number | null;
  bannerPriceEgp: number | null;
  featuredSlotYearlyPriceEgp: number | null;
  bannerYearlyPriceEgp: number | null;
  bookingFeeEgp: number | null;
  bookingFeeCapEgp: number | null;
  freeBookingUntilClinics: number | null;
};
type Settings = {
  greetingAr: string;
  headlineAr: string;
  sublineAr: string;
  kickerAr: string;
  searchPlaceholderAr: string;
  quickChips: Chip[];
  sections: Section[];
  trustLineAr: string;
  rankingNoteAr: string;
  updatedAt?: string | null;
  pricing?: Pricing;
};

const EMPTY_PRICING: Pricing = {
  featuredSlotPriceEgp: null,
  bannerPriceEgp: null,
  featuredSlotYearlyPriceEgp: null,
  bannerYearlyPriceEgp: null,
  bookingFeeEgp: null,
  bookingFeeCapEgp: null,
  freeBookingUntilClinics: null,
};
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

const LABELS: Record<string, string> = {
  widget: 'عندك حجز؟',
  blocks: 'الأفضل وآراء العملاء',
  featured: 'المتميزين',
  slots: 'مواعيد متاحة النهاردة',
  stats: 'الأرقام الحقيقية',
  challenge: 'تحدي الشهر',
  specialties: 'التخصصات',
  openNow: 'مفتوح الآن',
  banner: 'المساحة الإعلانية',
  offers: 'العروض المميزة',
  steps: 'الحجز في ثلاث خطوات',
  partner: 'للعيادات والمعامل',
  faq: 'الأسئلة الشائعة',
};

const TILE_LABELS: Record<string, string> = {
  places: 'مكانًا في الدليل',
  villages: 'قرية ومنطقة',
  hours: 'مكانًا بمواعيد عمل منشورة',
  bookable: 'عيادات بمواعيد حجز أونلاين',
};

/**
 * The figures «تحدي الشهر» may count, each one a count the platform already keeps.
 *
 * There is no «رقم أكتبه أنا» among them on purpose: the bar moves on the platform's own numbers, and what he owns is
 * the goal, the words and the switch.
 */
const CHALLENGE_METRICS: Array<{ key: string; label: string; unit: string; target: number; minValue: number }> = [
  { key: 'BOOKINGS_MONTH', label: 'حجوزات الشهر المؤكدة', unit: 'حجز مؤكد الشهر ده', target: 100, minValue: 5 },
  { key: 'VISITS_MONTH', label: 'زيارات الشهر (صفحات اتفتحت)', unit: 'صفحة اتفتحت الشهر ده', target: 1000, minValue: 20 },
  { key: 'PLACES', label: 'أماكن الدليل', unit: 'مكان في الدليل', target: 200, minValue: 20 },
];

const KIND_LABELS: Record<string, string> = {
  CLINIC: 'عيادات',
  DOCTOR: 'أطباء',
  LAB: 'معامل',
  RADIOLOGY: 'أشعة',
  PHARMACY: 'صيدليات',
  OPTICS: 'بصريات',
  HOSPITAL: 'مستشفيات',
  FAMILY_HEALTH_UNIT: 'وحدات صحية',
  MEDICAL_SUPPLIES: 'مستلزمات طبية',
};

const EMPTY: Settings = {
  greetingAr: '',
  headlineAr: '',
  sublineAr: '',
  kickerAr: '',
  searchPlaceholderAr: '',
  quickChips: [],
  sections: [],
  trustLineAr: '',
  rankingNoteAr: '',
  updatedAt: null,
  pricing: EMPTY_PRICING,
};

export default function HomepageSettingsPanel({ call }: { call: Call }) {
  const [form, setForm] = useState<Settings>(EMPTY);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setErr('');
      const r = await call('/manage/homepage', 'GET', undefined, signal);
      if (signal?.aborted) return;
      setBusy(false);
      if (!r.ok) {
        setErr('مقدرتش أجيب إعدادات الرئيسية. جرّب تحديث الصفحة.');
        return;
      }
      setForm({ ...EMPTY, ...(r.data as Settings) });
    },
    [call],
  );

  // The panel is dropped as the desk moves between sections: its read goes with it.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const set = (patch: Partial<Settings>) => setForm((current) => ({ ...current, ...patch }));
  const setSection = (index: number, patch: Partial<Section>) =>
    setForm((current) => ({
      ...current,
      sections: current.sections.map((section, i) => (i === index ? { ...section, ...patch } : section)),
    }));
  const move = (index: number, delta: number) =>
    setForm((current) => {
      const next = [...current.sections];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...current, sections: next };
    });
  const setChip = (index: number, patch: Partial<Chip>) =>
    setForm((current) => ({
      ...current,
      quickChips: current.quickChips.map((chip, i) => (i === index ? { ...chip, ...patch } : chip)),
    }));
  const moveChip = (index: number, delta: number) =>
    setForm((current) => {
      const next = [...current.quickChips];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return { ...current, quickChips: next };
    });

  async function save() {
    setMsg('');
    setErr('');
    setSaving(true);
    const r = await call('/manage/homepage', 'PATCH', {
      headlineAr: form.headlineAr.trim(),
      sublineAr: form.sublineAr.trim(),
      greetingAr: form.greetingAr.trim(),
      kickerAr: form.kickerAr.trim(),
      searchPlaceholderAr: form.searchPlaceholderAr.trim(),
      trustLineAr: form.trustLineAr.trim(),
      rankingNoteAr: form.rankingNoteAr.trim(),
      // A price he cleared is sent as null, so the panel shows «غير محدد» again instead of the old figure.
      ...(form.pricing ?? EMPTY_PRICING),
      // A row he emptied is not sent at all; a row he filled but pointed nowhere is sent, and the API tells him why.
      quickChips: form.quickChips
        .map((c) => ({ label: c.label.trim(), kind: c.kind, target: c.target.trim(), enabled: c.enabled }))
        .filter((c) => c.label && c.target),
      sections: form.sections.map((s) => ({
        key: s.key,
        enabled: s.enabled,
        limit: Number(s.limit) || 0,
        ...(s.key === 'openNow'
          ? {
              minCards: Number(s.minCards ?? 1),
              laterHours: Number(s.laterHours ?? 6),
              kinds: s.kinds ?? [],
            }
          : {}),
        ...(s.key === 'stats'
          ? {
              showBookings: s.showBookings === true,
              minBookings: Number(s.minBookings ?? 5),
              tiles: (s.tiles ?? []).map((tile) => ({
                key: tile.key,
                enabled: tile.enabled !== false,
                ...(tile.labelAr && tile.labelAr.trim() ? { labelAr: tile.labelAr.trim() } : {}),
              })),
            }
          : {}),
        ...(s.key === 'slots' ? { horizonHours: Number(s.horizonHours ?? 72) } : {}),
        ...(s.key === 'challenge'
          ? {
              metric: s.metric ?? 'BOOKINGS_MONTH',
              target: Number(s.target ?? 0),
              minValue: Number(s.minValue ?? 0),
              ...(s.unitAr && s.unitAr.trim() ? { unitAr: s.unitAr.trim() } : {}),
            }
          : {}),
        ...(s.key === 'faq' ? { faqs: (s.faqs ?? []).map((f) => ({ q: f.q.trim(), a: f.a.trim() })).filter((f) => f.q && f.a) } : {}),
        ...(s.key === 'steps' ? { steps: (s.steps ?? []).map((t) => t.trim()).filter(Boolean) } : {}),
        ...(s.titleAr !== undefined ? { titleAr: s.titleAr.trim() } : {}),
        ...(s.sublineAr !== undefined ? { sublineAr: s.sublineAr.trim() } : {}),
        ...(s.hintAr !== undefined ? { hintAr: s.hintAr.trim() } : {}),
        ...(s.buttonAr !== undefined ? { buttonAr: s.buttonAr.trim() } : {}),
        ...(s.href !== undefined ? { href: s.href.trim() } : {}),
      })),
    });
    setSaving(false);
    if (!r.ok) {
      setErr(r.status === 400 ? 'فيه خانة مش مظبوطة. راجع الروابط والأرقام.' : 'الحفظ فشل. جرّب تاني.');
      return;
    }
    setForm({ ...EMPTY, ...(r.data as Settings) });
    setMsg('اتحفظ. الرئيسية اتغيرت على طول من غير نشر.');
  }

  return (
    <div>
      <div className="section-heading">
        <h2>الصفحة الرئيسية</h2>
        <span>اللي بيتكتب هنا هو اللي الزائر بيشوفه، والتغيير بيظهر على طول من غير نشر</span>
      </div>
      {err && <p className="error">{err}</p>}
      {msg && <p className="ok">{msg}</p>}
      {busy ? (
        <p>بنحمّل…</p>
      ) : (
        <div className="manage-form">
          <label htmlFor="home-headline">العنوان الرئيسي (السطر الأول والأكبر)</label>
          <input id="home-headline" value={form.headlineAr} onChange={(e) => set({ headlineAr: e.target.value })} />
          <p className="hint">
            سيبه فاضي ليرجع للعنوان المعتمد. اسم المدينة مش لازم يكون هنا، هو في عنوان الصفحة ووصفها والبيانات المنظمة.
          </p>

          <label htmlFor="home-subline">السطر الثاني، تحت العنوان</label>
          <textarea id="home-subline" rows={2} value={form.sublineAr} onChange={(e) => set({ sublineAr: e.target.value })} />

          <label htmlFor="home-greeting">السطر الثالث، سطر الترحيب</label>
          <input id="home-greeting" value={form.greetingAr} onChange={(e) => set({ greetingAr: e.target.value })} />
          <p className="hint">سيبه فاضي لو مش عايزه يظهر. الترتيب فوق البحث: العنوان، ثم السطر اللي تحته، ثم الترحيب، ثم سطر الدليل.</p>

          <label htmlFor="home-kicker">السطر الرابع، أصغرهم</label>
          <input id="home-kicker" value={form.kickerAr} onChange={(e) => set({ kickerAr: e.target.value })} />
          <p className="hint">سطر الدليل تحت الترحيب، زي «دليل مطوبس الطبي». سيبه فاضي ليرجع للمعتمد.</p>

          <label htmlFor="home-placeholder">نص مربع البحث</label>
          <input id="home-placeholder" value={form.searchPlaceholderAr} onChange={(e) => set({ searchPlaceholderAr: e.target.value })} />
          <p className="hint">أمثلة على اللي الزائر يكتبه، مش جملة تعريفية.</p>

          <label>الكلمات السريعة تحت مربع البحث</label>
          <p className="hint">
            الكلمة اللي الزائر بيشوفها تحت البحث. كل كلمة بتقول بتودي على إيه: قسم من الصفحة نفسها، أو بحث بكلمة، أو رابط. الترتيب من فوق
            لتحت هو ترتيب ظهورها، والكلمة اللي تقفلها بتفضل محفوظة ومش بتظهر للزائر. ولو الكلمة بتشاور على قسم مقفول من «ترتيب الأقسام» تحت،
            مش هتظهر على الصفحة.
          </p>
          {form.quickChips.map((chip, i) => (
            <div key={i} className="hp-row">
              <input
                aria-label={`كلمة ${i + 1}`}
                value={chip.label}
                onChange={(e) => setChip(i, { label: e.target.value })}
                placeholder="الكلمة"
                className="hp-flex-120"
              />
              <select
                aria-label={`نوع الكلمة ${i + 1}`}
                value={chip.kind}
                onChange={(e) => {
                  const kind = e.target.value as QuickChipKind;
                  // The target belongs to the kind, so switching it starts from a value that makes sense for the new one.
                  setChip(i, { kind, target: kind === 'section' ? (CHIP_SECTIONS[0]?.key ?? '') : kind === 'link' ? '/' : '' });
                }}
                className="hp-flex-120"
              >
                <option value="section">قسم في الرئيسية</option>
                <option value="search">بحث</option>
                <option value="link">رابط</option>
              </select>
              {chip.kind === 'section' ? (
                <select
                  aria-label={`قسم الكلمة ${i + 1}`}
                  value={chip.target}
                  onChange={(e) => setChip(i, { target: e.target.value })}
                  className="hp-flex-wide"
                >
                  {CHIP_SECTIONS.map((section) => (
                    <option key={section.key} value={section.key}>
                      {section.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  aria-label={chip.kind === 'search' ? `بحث الكلمة ${i + 1}` : `رابط الكلمة ${i + 1}`}
                  dir={chip.kind === 'link' ? 'ltr' : undefined}
                  value={chip.target}
                  onChange={(e) => setChip(i, { target: e.target.value })}
                  placeholder={chip.kind === 'search' ? 'أسنان' : '/contact'}
                  className="hp-flex-wide"
                />
              )}
              <label className="hp-check">
                <input
                  type="checkbox"
                  aria-label={`إظهار الكلمة ${i + 1}`}
                  checked={chip.enabled}
                  onChange={(e) => setChip(i, { enabled: e.target.checked })}
                />{' '}
                ظاهر
              </label>
              <button type="button" onClick={() => moveChip(i, -1)} aria-label={`اطلع الكلمة ${i + 1}`}>
                ↑
              </button>
              <button type="button" onClick={() => moveChip(i, 1)} aria-label={`انزل الكلمة ${i + 1}`}>
                ↓
              </button>
              <button
                type="button"
                onClick={() => set({ quickChips: form.quickChips.filter((_, idx) => idx !== i) })}
                aria-label={`امسح الكلمة ${i + 1}`}
              >
                امسح
              </button>
            </div>
          ))}
          {form.quickChips.length < MAX_CHIPS && (
            <button
              type="button"
              onClick={() => set({ quickChips: [...form.quickChips, { label: '', kind: 'search', target: '', enabled: true }] })}
            >
              + كلمة
            </button>
          )}

          <h3 style={{ marginTop: 24 }}>البانر تحت الكلمات</h3>
          <p className="hint">
            صورة جاهزة بتتحط تحت الكلمات السريعة مباشرة، وبتفتح على لينك، وليها تاريخ بداية وتاريخ نهاية اختياريين، وبيتكتب عليها «إعلان».
            دي نفس مساحة الإعلانات اللي في تبويب «المفاتيح والمساحات»، وبتتظبط من هنا كمان: صورة واحدة في المساحة، وبتظهر بس لو المساحة
            مفتوحة والنهاردة جوه تواريخها. الكلمات لوحدها بتفضل زي ما هي، والبانر مش بياخد مكانها.
          </p>
          <ChipsBanner call={call} />

          <label>ترتيب الأقسام</label>
          <p className="hint">الترتيب من فوق لتحت هو ترتيب الصفحة. اقفل أي قسم يختفي، وعدد البطاقات بيتحكم في طوله.</p>
          {form.sections.map((section, i) => (
            <div key={section.key} className="manage-panel hp-section">
              <div className="hp-row hp-row-center">
                <strong className="hp-name">{LABELS[section.key] ?? 'قسم'}</strong>
                <label className="hp-check">
                  <input type="checkbox" checked={section.enabled} onChange={(e) => setSection(i, { enabled: e.target.checked })} /> ظاهر
                </label>
                <label className="hp-check">
                  عدد البطاقات
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={section.limit}
                    onChange={(e) => setSection(i, { limit: Number(e.target.value) })}
                    className="hp-num-sm"
                  />
                </label>
                <button type="button" onClick={() => move(i, -1)} aria-label="اطلع">
                  ↑
                </button>
                <button type="button" onClick={() => move(i, 1)} aria-label="انزل">
                  ↓
                </button>
              </div>

              {section.key === 'stats' && (
                <div className="hp-group">
                  <label className="hp-check">
                    <input
                      type="checkbox"
                      checked={section.showBookings === true}
                      onChange={(e) => setSection(i, { showBookings: e.target.checked })}
                    />{' '}
                    إظهار سطر عدد الحجوزات المؤكدة هذا الشهر
                  </label>
                  <p className="hint">
                    مقفول دلوقتي: الرقم بيعدّ كل الحجوزات المؤكدة، وحجوزات الاختبار اللي عاملاها فريق المراجعة داخلة في العدّ. افتحه لما يبقى
                    وراه حجوزات حقيقية، والزائر مش هيشوف السطر طول ما هو مقفول.
                  </p>
                  <label>أقل عدد حجوزات قبل ظهور رقم الحجوزات</label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={section.minBookings ?? 5}
                    onChange={(e) => setSection(i, { minBookings: Number(e.target.value) })}
                    className="hp-num"
                  />
                  <p className="hint">أقل من الرقم ده الرقم مش بيظهر خالص، مش بيظهر صفر.</p>
                  <label>الخانات</label>
                  <p className="hint">الرقم نفسه بيتحسب من الدليل وقت فتح الصفحة، ومش بيتحفظ. الخانة اللي رقمها صفر مش بتظهر.</p>
                  {(section.tiles ?? []).map((tile, ti) => (
                    <div key={tile.key} className="hp-row hp-row-center hp-row-tight">
                      <label className="hp-check hp-check-fixed">
                        <input
                          type="checkbox"
                          checked={tile.enabled !== false}
                          onChange={(e) =>
                            setSection(i, {
                              tiles: (section.tiles ?? []).map((t, idx) => (idx === ti ? { ...t, enabled: e.target.checked } : t)),
                            })
                          }
                        />{' '}
                        {TILE_LABELS[tile.key] ?? tile.key}
                      </label>
                      <input
                        aria-label={`نص الخانة ${ti + 1}`}
                        value={tile.labelAr ?? ''}
                        placeholder={TILE_LABELS[tile.key] ?? ''}
                        onChange={(e) =>
                          setSection(i, {
                            tiles: (section.tiles ?? []).map((t, idx) => (idx === ti ? { ...t, labelAr: e.target.value } : t)),
                          })
                        }
                        className="hp-flex-200"
                      />
                    </div>
                  ))}
                </div>
              )}

              {section.key === 'slots' && (
                <div className="hp-group">
                  <label>كام ساعة قدام يدوّر على مواعيد</label>
                  <input
                    type="number"
                    min={1}
                    max={336}
                    value={section.horizonHours ?? 72}
                    onChange={(e) => setSection(i, { horizonHours: Number(e.target.value) })}
                    className="hp-num"
                  />
                  <p className="hint">المواعيد بتيجي من جدول كل عيادة لحظة فتح الصفحة. لو مفيش موعد في المدة دي القسم مش بيظهر.</p>
                </div>
              )}

              {section.key === 'faq' && (
                <div className="hp-group">
                  <label>الأسئلة والأجوبة</label>
                  <p className="hint">امسح السؤال وجوابه لو مش عايزه. لو مسحتهم كلهم بترجع الأسئلة المعتمدة.</p>
                  {(section.faqs ?? []).map((faq, fi) => (
                    <div key={fi} className="hp-block">
                      <input
                        aria-label={`سؤال ${fi + 1}`}
                        value={faq.q}
                        placeholder="السؤال"
                        onChange={(e) =>
                          setSection(i, {
                            faqs: (section.faqs ?? []).map((f, idx) => (idx === fi ? { ...f, q: e.target.value } : f)),
                          })
                        }
                      />
                      <textarea
                        aria-label={`جواب ${fi + 1}`}
                        rows={2}
                        value={faq.a}
                        placeholder="الجواب"
                        onChange={(e) =>
                          setSection(i, {
                            faqs: (section.faqs ?? []).map((f, idx) => (idx === fi ? { ...f, a: e.target.value } : f)),
                          })
                        }
                      />
                      <button type="button" onClick={() => setSection(i, { faqs: (section.faqs ?? []).filter((_, idx) => idx !== fi) })}>
                        امسح السؤال
                      </button>
                    </div>
                  ))}
                  {(section.faqs ?? []).length < 12 && (
                    <button type="button" onClick={() => setSection(i, { faqs: [...(section.faqs ?? []), { q: '', a: '' }] })}>
                      + سؤال
                    </button>
                  )}
                </div>
              )}

              {section.key === 'openNow' && (
                <div className="hp-group">
                  <label>أقل عدد بطاقات قبل ما القسم يختفي</label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={section.minCards ?? 1}
                    onChange={(e) => setSection(i, { minCards: Number(e.target.value) })}
                    className="hp-num"
                  />
                  <label>كام ساعة قدام يدوّر على أماكن تفتح لاحقًا</label>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    value={section.laterHours ?? 6}
                    onChange={(e) => setSection(i, { laterHours: Number(e.target.value) })}
                    className="hp-num"
                  />
                  <label>أنواع الأماكن اللي تدخل القسم</label>
                  <div className="hp-chips">
                    {Object.entries(KIND_LABELS).map(([kind, label]) => (
                      <label key={kind} className="hp-check hp-check-tight">
                        <input
                          type="checkbox"
                          checked={(section.kinds ?? []).includes(kind)}
                          onChange={(e) =>
                            setSection(i, {
                              kinds: e.target.checked ? [...(section.kinds ?? []), kind] : (section.kinds ?? []).filter((k) => k !== kind),
                            })
                          }
                        />{' '}
                        {label}
                      </label>
                    ))}
                  </div>
                  <p className="hint">القسم بيعتمد على مواعيد العمل المنشورة بس، ومش بيعرض أي وقت حجز.</p>
                </div>
              )}

              {section.key === 'steps' && (
                <div className="hp-group">
                  {[0, 1, 2].map((index) => (
                    <div key={index}>
                      <label>الخطوة {index + 1}</label>
                      <textarea
                        rows={2}
                        value={(section.steps ?? [])[index] ?? ''}
                        onChange={(e) => {
                          const steps = [...(section.steps ?? ['', '', ''])];
                          steps[index] = e.target.value;
                          setSection(i, { steps });
                        }}
                      />
                    </div>
                  ))}
                </div>
              )}

              {section.key === 'challenge' && (
                <div className="hp-group">
                  <label>الرقم اللي الشريط بيعدّه</label>
                  <select
                    aria-label="الرقم اللي تحدي الشهر بيعدّه"
                    value={section.metric ?? 'BOOKINGS_MONTH'}
                    onChange={(e) => {
                      const picked = CHALLENGE_METRICS.find((m) => m.key === e.target.value);
                      // Switching the figure brings its own goal and floor with it, so the bar never opens on a goal that
                      // belonged to another count. He can change both right under it.
                      setSection(i, {
                        metric: e.target.value,
                        target: picked?.target ?? section.target,
                        minValue: picked?.minValue ?? section.minValue,
                      });
                    }}
                  >
                    {CHALLENGE_METRICS.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <p className="hint">
                    الأرقام دي كلها بتتحسب من المنصة نفسها وقت فتح الصفحة، ومفيش خانة تكتب فيها الرقم بنفسك. حجوزات الشهر هي المؤكدة بس،
                    والزيارات هي الصفحات اللي اتفتحت.
                  </p>
                  <label>الهدف</label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    value={section.target ?? 0}
                    onChange={(e) => setSection(i, { target: Number(e.target.value) })}
                    className="hp-num"
                  />
                  <label>أقل رقم يظهر قبله</label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={section.minValue ?? 0}
                    onChange={(e) => setSection(i, { minValue: Number(e.target.value) })}
                    className="hp-num"
                  />
                  <p className="hint">
                    تحت الرقم ده القسم كله مش بيظهر، مش بيظهر رقم صغير ماله معنى. والحجوزات والزيارات بيبدأوا من أول الشهر، فالرقم بيرجع صفر
                    أول كل شهر.
                  </p>
                  <label>الرقم بيمثل إيه</label>
                  <input
                    value={section.unitAr ?? ''}
                    placeholder={CHALLENGE_METRICS.find((m) => m.key === (section.metric ?? 'BOOKINGS_MONTH'))?.unit ?? ''}
                    onChange={(e) => setSection(i, { unitAr: e.target.value })}
                  />
                  <p className="hint">
                    الكلمة اللي بتقفل سطر الرقم. سيبها فاضية تاخد الكلمة الافتراضية للرقم اللي مختاره. في السطر تحت الشريط تقدر تكتب{' '}
                    <code>{'{value}'}</code> و<code>{'{target}'}</code> و<code>{'{remaining}'}</code> و<code>{'{unit}'}</code> والرقم بيتحط
                    مكانهم وقت العرض.
                  </p>
                </div>
              )}

              {(section.key === 'widget' || section.key === 'partner' || section.key === 'challenge') && (
                <div className="hp-group">
                  <label>العنوان</label>
                  <input value={section.titleAr ?? ''} onChange={(e) => setSection(i, { titleAr: e.target.value })} />
                  <label>السطر</label>
                  <textarea rows={2} value={section.sublineAr ?? ''} onChange={(e) => setSection(i, { sublineAr: e.target.value })} />
                  {section.key === 'widget' && (
                    <>
                      <label htmlFor="home-widget-hint">السطر التوضيحي تحت العنوان</label>
                      <textarea
                        id="home-widget-hint"
                        rows={3}
                        value={section.hintAr ?? ''}
                        onChange={(e) => setSection(i, { hintAr: e.target.value })}
                      />
                      <p className="hint">
                        سطر صغير بيقول للمريض من فين يجيب رقم الحجز ورمز الإدارة، وإن الرقم لوحده مش كفاية. سيب الخانة فاضية يرجع للنص
                        المعتمد.
                      </p>
                    </>
                  )}
                  <label>نص الزر</label>
                  <input value={section.buttonAr ?? ''} onChange={(e) => setSection(i, { buttonAr: e.target.value })} />
                  <label>رابط الزر</label>
                  <input dir="ltr" value={section.href ?? ''} onChange={(e) => setSection(i, { href: e.target.value })} />
                </div>
              )}
            </div>
          ))}

          <label htmlFor="home-trust">سطر مصدر الأرقام</label>
          <input id="home-trust" value={form.trustLineAr} onChange={(e) => set({ trustLineAr: e.target.value })} />

          <label htmlFor="home-ranking">سطر التذييل عن المواضع المدفوعة</label>
          <textarea id="home-ranking" rows={2} value={form.rankingNoteAr} onChange={(e) => set({ rankingNoteAr: e.target.value })} />
          <p className="hint">ده وعد للمريض: المواضع المدفوعة متعلَّمة، والترتيب بعدها مش للبيع.</p>

          <h3 style={{ marginTop: 24 }}>التسعير</h3>
          <p className="hint">
            الأرقام هنا بتقول المكان المدفوع يتكلف كام. وهي لوحدها مش بتعرض حد ولا بتفعّل إعلان: المكان بيظهر في موضع مدفوع بس لما تحطه في
            «المتميزين»، وساعتها بس بيشيل لافتة «مميز». سيب الخانة فاضية لو لسه مش عايز تحدد سعر، ولوحة التحكم هتقول «غير محدد» ومش هتقول
            رقم من عندها.
          </p>
          <label htmlFor="price-featured">المكان المميز في التخصص، شهريًا (جنيه)</label>
          <input
            id="price-featured"
            type="number"
            min={0}
            inputMode="numeric"
            value={form.pricing?.featuredSlotPriceEgp ?? ''}
            placeholder="غير محدد"
            onChange={(e) =>
              set({
                pricing: {
                  ...(form.pricing ?? EMPTY_PRICING),
                  featuredSlotPriceEgp: e.target.value === '' ? null : Number(e.target.value),
                },
              })
            }
          />
          <label htmlFor="price-banner">بانر العروض في الرئيسية، شهريًا (جنيه)</label>
          <input
            id="price-banner"
            type="number"
            min={0}
            inputMode="numeric"
            value={form.pricing?.bannerPriceEgp ?? ''}
            placeholder="غير محدد"
            onChange={(e) =>
              set({
                pricing: { ...(form.pricing ?? EMPTY_PRICING), bannerPriceEgp: e.target.value === '' ? null : Number(e.target.value) },
              })
            }
          />
          <label htmlFor="price-featured-yearly">التميز في التخصص، سنويًا (جنيه)</label>
          <input
            id="price-featured-yearly"
            type="number"
            min={0}
            inputMode="numeric"
            value={form.pricing?.featuredSlotYearlyPriceEgp ?? ''}
            placeholder="غير محدد"
            onChange={(e) =>
              set({
                pricing: {
                  ...(form.pricing ?? EMPTY_PRICING),
                  featuredSlotYearlyPriceEgp: e.target.value === '' ? null : Number(e.target.value),
                },
              })
            }
          />
          <label htmlFor="price-banner-yearly">بانر الرئيسية، سنويًا (جنيه)</label>
          <input
            id="price-banner-yearly"
            type="number"
            min={0}
            inputMode="numeric"
            value={form.pricing?.bannerYearlyPriceEgp ?? ''}
            placeholder="غير محدد"
            onChange={(e) =>
              set({
                pricing: {
                  ...(form.pricing ?? EMPTY_PRICING),
                  bannerYearlyPriceEgp: e.target.value === '' ? null : Number(e.target.value),
                },
              })
            }
          />
          <p className="hint">السعر السنوي خانة لوحده، مش الشهري × ١٢: لو سبتها فاضية، الإعلان بيتعرض بسعر شهري ومفيش رقم سنوي بيتقال.</p>
          <label htmlFor="price-fee">الحجز المباشر، لكل حجز مؤكد (جنيه)</label>
          <input
            id="price-fee"
            type="number"
            min={0}
            inputMode="numeric"
            value={form.pricing?.bookingFeeEgp ?? ''}
            placeholder="غير محدد"
            onChange={(e) =>
              set({ pricing: { ...(form.pricing ?? EMPTY_PRICING), bookingFeeEgp: e.target.value === '' ? null : Number(e.target.value) } })
            }
          />
          <label htmlFor="price-cap">أقصى مبلغ شهري من رسم الحجز (جنيه)</label>
          <input
            id="price-cap"
            type="number"
            min={0}
            inputMode="numeric"
            value={form.pricing?.bookingFeeCapEgp ?? ''}
            placeholder="غير محدد"
            onChange={(e) =>
              set({
                pricing: { ...(form.pricing ?? EMPTY_PRICING), bookingFeeCapEgp: e.target.value === '' ? null : Number(e.target.value) },
              })
            }
          />
          <label htmlFor="price-free">الحجز المباشر مجاني لحد ما عدد العيادات اللي بتحجز أونلاين يوصل</label>
          <input
            id="price-free"
            type="number"
            min={0}
            inputMode="numeric"
            value={form.pricing?.freeBookingUntilClinics ?? ''}
            placeholder="غير محدد"
            onChange={(e) =>
              set({
                pricing: {
                  ...(form.pricing ?? EMPTY_PRICING),
                  freeBookingUntilClinics: e.target.value === '' ? null : Number(e.target.value),
                },
              })
            }
          />
          <p className="hint">ده رقم عيّناه احنا (10 عيادات)، ومش سعر: عايزه يتغيّر من غير نشر.</p>

          <button type="button" disabled={saving} onClick={() => void save()}>
            {saving ? 'بيتحفظ…' : 'احفظ الرئيسية'}
          </button>
          {form.updatedAt && (
            <p className="hint">آخر تعديل: {new Date(form.updatedAt).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' })}</p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The banner under the quick words, edited where the words are.
 *
 * It is the same ad the «المفاتيح والمساحات» tab manages, with the same picture upload, link and dates — one mechanism,
 * two doors — because the owner asked for the block in this area. Its switch is shown here too: a banner nobody can see
 * is not finished, and hiding which switch controls it would send him looking.
 */
function ChipsBanner({ call }: { call: Call }) {
  const [switches, setSwitches] = useState<Array<{ key: string; isEnabled: boolean }>>([]);
  const [ads, setAds] = useState<AdRow[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const [s, a] = await Promise.all([call('/manage/features', 'GET', undefined, signal), call('/manage/ads', 'GET', undefined, signal)]);
      if (signal?.aborted) return;
      if (s.ok) setSwitches(Array.isArray(s.data) ? (s.data as Array<{ key: string; isEnabled: boolean }>) : []);
      if (a.ok) setAds((a.data as { items?: AdRow[] }).items ?? []);
    },
    [call],
  );
  // The banner block is dropped with the tab that holds it: both of its reads go with it.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const open = switches.find((row) => row.key === PLACEMENT_SWITCH.HOME_CHIPS_BANNER)?.isEnabled === true;

  async function flip() {
    setBusy(true);
    setMsg('');
    const r = await call(`/manage/features/${PLACEMENT_SWITCH.HOME_CHIPS_BANNER}`, 'PATCH', { enabled: !open });
    await load();
    setBusy(false);
    setMsg(
      r.ok ? (open ? 'المساحة اتقفلت. البانر مش بيظهر للزائر.' : 'المساحة اتفتحت. البانر بيظهر في تواريخه.') : 'مقدرناش نغيّر المفتاح.',
    );
  }

  const mine = ads.filter((ad) => ad.placement === 'HOME_CHIPS_BANNER');

  return (
    <div className="manage-panel">
      <div className="hp-row hp-row-center">
        <span className={`switch-state ${open ? 'on' : 'off'}`}>{open ? 'المساحة مفتوحة' : 'المساحة مقفولة'}</span>
        <button type="button" disabled={busy} onClick={() => void flip()}>
          {busy ? '...' : open ? 'اقفل المساحة' : 'افتح المساحة'}
        </button>
        <span className="hint">مقفولة يعني البانر مش بيظهر للزائر، والصورة تفضل محفوظة.</span>
      </div>
      {msg && (
        <p className="manage-message" role="status">
          {msg}
        </p>
      )}
      {mine.map((ad) => (
        <AdRowView key={ad.id} ad={ad} call={call} onChanged={load} setMsg={setMsg} />
      ))}
      <AdForm placement="HOME_CHIPS_BANNER" call={call} onSaved={load} setMsg={setMsg} />
    </div>
  );
}
