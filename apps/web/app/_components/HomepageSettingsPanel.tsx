'use client';

import { useCallback, useEffect, useState } from 'react';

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
type Chip = { label: string; href: string };
type Tile = { key: string; enabled: boolean; labelAr?: string };
type Faq = { q: string; a: string };
type Section = {
  key: string; enabled: boolean; limit: number;
  minCards?: number; minBookings?: number; showBookings?: boolean; laterHours?: number; horizonHours?: number; kinds?: string[];
  tiles?: Tile[]; faqs?: Faq[];
  steps?: string[]; titleAr?: string; sublineAr?: string; hintAr?: string; buttonAr?: string; href?: string;
};
/** What he asks for a paid placement. Null is a real value: no price is set, and the panel says so. */
type Pricing = {
  featuredSlotPriceEgp: number | null; bannerPriceEgp: number | null; bookingFeeEgp: number | null;
  bookingFeeCapEgp: number | null; freeBookingUntilClinics: number | null;
};
type Settings = {
  greetingAr: string; headlineAr: string; sublineAr: string; kickerAr: string; searchPlaceholderAr: string; quickChips: Chip[];
  sections: Section[]; trustLineAr: string; rankingNoteAr: string; updatedAt?: string | null; pricing?: Pricing;
};

const EMPTY_PRICING: Pricing = {
  featuredSlotPriceEgp: null, bannerPriceEgp: null, bookingFeeEgp: null, bookingFeeCapEgp: null, freeBookingUntilClinics: null,
};
type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;

const LABELS: Record<string, string> = {
  widget: 'عندك حجز؟',
  slots: 'مواعيد متاحة النهاردة',
  stats: 'الأرقام الحقيقية',
  specialties: 'التخصصات',
  openNow: 'مفتوح الآن',
  banner: 'المساحة الإعلانية',
  offers: 'العروض المميزة',
  steps: 'الحجز في ثلاث خطوات',
  partner: 'للعيادات والمعامل',
  faq: 'الأسئلة الشائعة',
};

const TILE_LABELS: Record<string, string> = {
  places: 'مكانًا في الدليل', villages: 'قرية ومنطقة',
  hours: 'مكانًا بمواعيد عمل منشورة', bookable: 'عيادات بمواعيد حجز أونلاين',
};

const KIND_LABELS: Record<string, string> = {
  CLINIC: 'عيادات', DOCTOR: 'أطباء', LAB: 'معامل', RADIOLOGY: 'أشعة',
  PHARMACY: 'صيدليات', OPTICS: 'بصريات', HOSPITAL: 'مستشفيات',
  FAMILY_HEALTH_UNIT: 'وحدات صحية', MEDICAL_SUPPLIES: 'مستلزمات طبية',
};

const EMPTY: Settings = {
  greetingAr: '', headlineAr: '', sublineAr: '', kickerAr: '', searchPlaceholderAr: '', quickChips: [], sections: [],
  trustLineAr: '', rankingNoteAr: '', updatedAt: null, pricing: EMPTY_PRICING,
};

export default function HomepageSettingsPanel({ call }: { call: Call }) {
  const [form, setForm] = useState<Settings>(EMPTY);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setBusy(true); setErr('');
    const r = await call('/manage/homepage');
    setBusy(false);
    if (!r.ok) { setErr('مقدرتش أجيب إعدادات الرئيسية. جرّب تحديث الصفحة.'); return; }
    setForm({ ...EMPTY, ...(r.data as Settings) });
  }, [call]);

  useEffect(() => { void load(); }, [load]);

  const set = (patch: Partial<Settings>) => setForm((current) => ({ ...current, ...patch }));
  const setSection = (index: number, patch: Partial<Section>) => setForm((current) => ({
    ...current,
    sections: current.sections.map((section, i) => (i === index ? { ...section, ...patch } : section)),
  }));
  const move = (index: number, delta: number) => setForm((current) => {
    const next = [...current.sections];
    const target = index + delta;
    if (target < 0 || target >= next.length) return current;
    [next[index], next[target]] = [next[target], next[index]];
    return { ...current, sections: next };
  });

  async function save() {
    setMsg(''); setErr(''); setSaving(true);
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
      quickChips: form.quickChips.map((c) => ({ label: c.label.trim(), href: c.href.trim() })).filter((c) => c.label && c.href),
      sections: form.sections.map((s) => ({
        key: s.key, enabled: s.enabled, limit: Number(s.limit) || 0,
        ...(s.key === 'openNow' ? {
          minCards: Number(s.minCards ?? 1), laterHours: Number(s.laterHours ?? 6), kinds: s.kinds ?? [],
        } : {}),
        ...(s.key === 'stats' ? {
          showBookings: s.showBookings === true,
          minBookings: Number(s.minBookings ?? 5),
          tiles: (s.tiles ?? []).map((tile) => ({
            key: tile.key, enabled: tile.enabled !== false,
            ...(tile.labelAr && tile.labelAr.trim() ? { labelAr: tile.labelAr.trim() } : {}),
          })),
        } : {}),
        ...(s.key === 'slots' ? { horizonHours: Number(s.horizonHours ?? 72) } : {}),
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

  return <div>
    <div className="section-heading">
      <h2>الصفحة الرئيسية</h2>
      <span>اللي بيتكتب هنا هو اللي الزائر بيشوفه، والتغيير بيظهر على طول من غير نشر</span>
    </div>
    {err && <p className="error">{err}</p>}
    {msg && <p className="ok">{msg}</p>}
    {busy ? <p>بنحمّل…</p> : <div className="manage-form">
      <label htmlFor="home-headline">العنوان الرئيسي (السطر الأول والأكبر)</label>
      <input id="home-headline" value={form.headlineAr} onChange={(e) => set({ headlineAr: e.target.value })} />
      <p className="hint">سيبه فاضي ليرجع للعنوان المعتمد. اسم المدينة مش لازم يكون هنا، هو في عنوان الصفحة ووصفها والبيانات المنظمة.</p>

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

      <label>الكلمات السريعة تحت البحث</label>
      {form.quickChips.map((chip, i) => <div key={i} className="hp-row">
        <input aria-label={`كلمة ${i + 1}`} value={chip.label} onChange={(e) => set({ quickChips: form.quickChips.map((c, idx) => idx === i ? { ...c, label: e.target.value } : c) })} placeholder="الكلمة" className="hp-flex-120" />
        <input aria-label={`رابط الكلمة ${i + 1}`} dir="ltr" value={chip.href} onChange={(e) => set({ quickChips: form.quickChips.map((c, idx) => idx === i ? { ...c, href: e.target.value } : c) })} placeholder="/search?q=…" className="hp-flex-wide" />
        <button type="button" onClick={() => set({ quickChips: form.quickChips.filter((_, idx) => idx !== i) })}>امسح</button>
      </div>)}
      {form.quickChips.length < 4 && <button type="button" onClick={() => set({ quickChips: [...form.quickChips, { label: '', href: '' }] })}>+ كلمة</button>}

      <label>ترتيب الأقسام</label>
      <p className="hint">الترتيب من فوق لتحت هو ترتيب الصفحة. اقفل أي قسم يختفي، وعدد البطاقات بيتحكم في طوله.</p>
      {form.sections.map((section, i) => <div key={section.key} className="manage-panel hp-section">
        <div className="hp-row hp-row-center">
          <strong className="hp-name">{LABELS[section.key] ?? section.key}</strong>
          <label className="hp-check">
            <input type="checkbox" checked={section.enabled} onChange={(e) => setSection(i, { enabled: e.target.checked })} /> ظاهر
          </label>
          <label className="hp-check">
            عدد البطاقات
            <input type="number" min={0} max={50} value={section.limit} onChange={(e) => setSection(i, { limit: Number(e.target.value) })} className="hp-num-sm" />
          </label>
          <button type="button" onClick={() => move(i, -1)} aria-label="اطلع">↑</button>
          <button type="button" onClick={() => move(i, 1)} aria-label="انزل">↓</button>
        </div>

        {section.key === 'stats' && <div className="hp-group">
          <label className="hp-check">
            <input type="checkbox" checked={section.showBookings === true} onChange={(e) => setSection(i, { showBookings: e.target.checked })} /> إظهار سطر عدد الحجوزات المؤكدة هذا الشهر
          </label>
          <p className="hint">مقفول دلوقتي: الرقم بيعدّ كل الحجوزات المؤكدة، وحجوزات الاختبار اللي عاملاها فريق المراجعة داخلة في العدّ. افتحه لما يبقى وراه حجوزات حقيقية، والزائر مش هيشوف السطر طول ما هو مقفول.</p>
          <label>أقل عدد حجوزات قبل ظهور رقم الحجوزات</label>
          <input type="number" min={0} max={1000} value={section.minBookings ?? 5} onChange={(e) => setSection(i, { minBookings: Number(e.target.value) })} className="hp-num" />
          <p className="hint">أقل من الرقم ده الرقم مش بيظهر خالص، مش بيظهر صفر.</p>
          <label>الخانات</label>
          <p className="hint">الرقم نفسه بيتحسب من الدليل وقت فتح الصفحة، ومش بيتحفظ. الخانة اللي رقمها صفر مش بتظهر.</p>
          {(section.tiles ?? []).map((tile, ti) => <div key={tile.key} className="hp-row hp-row-center hp-row-tight">
            <label className="hp-check hp-check-fixed">
              <input type="checkbox" checked={tile.enabled !== false} onChange={(e) => setSection(i, {
                tiles: (section.tiles ?? []).map((t, idx) => idx === ti ? { ...t, enabled: e.target.checked } : t),
              })} /> {TILE_LABELS[tile.key] ?? tile.key}
            </label>
            <input aria-label={`نص الخانة ${ti + 1}`} value={tile.labelAr ?? ''} placeholder={TILE_LABELS[tile.key] ?? ''} onChange={(e) => setSection(i, {
              tiles: (section.tiles ?? []).map((t, idx) => idx === ti ? { ...t, labelAr: e.target.value } : t),
            })} className="hp-flex-200" />
          </div>)}
        </div>}

        {section.key === 'slots' && <div className="hp-group">
          <label>كام ساعة قدام يدوّر على مواعيد</label>
          <input type="number" min={1} max={336} value={section.horizonHours ?? 72} onChange={(e) => setSection(i, { horizonHours: Number(e.target.value) })} className="hp-num" />
          <p className="hint">المواعيد بتيجي من جدول كل عيادة لحظة فتح الصفحة. لو مفيش موعد في المدة دي القسم مش بيظهر.</p>
        </div>}

        {section.key === 'faq' && <div className="hp-group">
          <label>الأسئلة والأجوبة</label>
          <p className="hint">امسح السؤال وجوابه لو مش عايزه. لو مسحتهم كلهم بترجع الأسئلة المعتمدة.</p>
          {(section.faqs ?? []).map((faq, fi) => <div key={fi} className="hp-block">
            <input aria-label={`سؤال ${fi + 1}`} value={faq.q} placeholder="السؤال" onChange={(e) => setSection(i, {
              faqs: (section.faqs ?? []).map((f, idx) => idx === fi ? { ...f, q: e.target.value } : f),
            })} />
            <textarea aria-label={`جواب ${fi + 1}`} rows={2} value={faq.a} placeholder="الجواب" onChange={(e) => setSection(i, {
              faqs: (section.faqs ?? []).map((f, idx) => idx === fi ? { ...f, a: e.target.value } : f),
            })} />
            <button type="button" onClick={() => setSection(i, { faqs: (section.faqs ?? []).filter((_, idx) => idx !== fi) })}>امسح السؤال</button>
          </div>)}
          {(section.faqs ?? []).length < 12 && <button type="button" onClick={() => setSection(i, { faqs: [...(section.faqs ?? []), { q: '', a: '' }] })}>+ سؤال</button>}
        </div>}

        {section.key === 'openNow' && <div className="hp-group">
          <label>أقل عدد بطاقات قبل ما القسم يختفي</label>
          <input type="number" min={0} max={20} value={section.minCards ?? 1} onChange={(e) => setSection(i, { minCards: Number(e.target.value) })} className="hp-num" />
          <label>كام ساعة قدام يدوّر على أماكن تفتح لاحقًا</label>
          <input type="number" min={0} max={24} value={section.laterHours ?? 6} onChange={(e) => setSection(i, { laterHours: Number(e.target.value) })} className="hp-num" />
          <label>أنواع الأماكن اللي تدخل القسم</label>
          <div className="hp-chips">
            {Object.entries(KIND_LABELS).map(([kind, label]) => <label key={kind} className="hp-check hp-check-tight">
              <input type="checkbox" checked={(section.kinds ?? []).includes(kind)} onChange={(e) => setSection(i, {
                kinds: e.target.checked ? [...(section.kinds ?? []), kind] : (section.kinds ?? []).filter((k) => k !== kind),
              })} /> {label}
            </label>)}
          </div>
          <p className="hint">القسم بيعتمد على مواعيد العمل المنشورة بس، ومش بيعرض أي وقت حجز.</p>
        </div>}

        {section.key === 'steps' && <div className="hp-group">
          {[0, 1, 2].map((index) => <div key={index}>
            <label>الخطوة {index + 1}</label>
            <textarea rows={2} value={(section.steps ?? [])[index] ?? ''} onChange={(e) => {
              const steps = [...(section.steps ?? ['', '', ''])];
              steps[index] = e.target.value;
              setSection(i, { steps });
            }} />
          </div>)}
        </div>}

        {(section.key === 'widget' || section.key === 'partner') && <div className="hp-group">
          <label>العنوان</label>
          <input value={section.titleAr ?? ''} onChange={(e) => setSection(i, { titleAr: e.target.value })} />
          <label>السطر</label>
          <textarea rows={2} value={section.sublineAr ?? ''} onChange={(e) => setSection(i, { sublineAr: e.target.value })} />
          {section.key === 'widget' && <>
            <label htmlFor="home-widget-hint">السطر التوضيحي تحت العنوان</label>
            <textarea id="home-widget-hint" rows={3} value={section.hintAr ?? ''} onChange={(e) => setSection(i, { hintAr: e.target.value })} />
            <p className="hint">سطر صغير بيقول للمريض من فين يجيب رقم الحجز ورمز الإدارة، وإن الرقم لوحده مش كفاية. سيب الخانة فاضية يرجع للنص المعتمد.</p>
          </>}
          <label>نص الزر</label>
          <input value={section.buttonAr ?? ''} onChange={(e) => setSection(i, { buttonAr: e.target.value })} />
          <label>رابط الزر</label>
          <input dir="ltr" value={section.href ?? ''} onChange={(e) => setSection(i, { href: e.target.value })} />
        </div>}
      </div>)}

      <label htmlFor="home-trust">سطر مصدر الأرقام</label>
      <input id="home-trust" value={form.trustLineAr} onChange={(e) => set({ trustLineAr: e.target.value })} />

      <label htmlFor="home-ranking">سطر التذييل عن المواضع المدفوعة</label>
      <textarea id="home-ranking" rows={2} value={form.rankingNoteAr} onChange={(e) => set({ rankingNoteAr: e.target.value })} />
      <p className="hint">ده وعد للمريض: المواضع المدفوعة متعلَّمة، والترتيب بعدها مش للبيع.</p>

      <h3 style={{ marginTop: 24 }}>التسعير</h3>
      <p className="hint">
        الأرقام هنا بتقول المكان المدفوع يتكلف كام. وهي لوحدها مش بتعرض حد ولا بتفعّل إعلان: المكان بيظهر في موضع
        مدفوع بس لما تحطه في «المتميزين»، وساعتها بس بيشيل لافتة «مميز». سيب الخانة فاضية لو لسه مش عايز تحدد سعر،
        ولوحة التحكم هتقول «غير محدد» ومش هتقول رقم من عندها.
      </p>
      <label htmlFor="price-featured">المكان المميز في التخصص، شهريًا (جنيه)</label>
      <input id="price-featured" type="number" min={0} inputMode="numeric" value={form.pricing?.featuredSlotPriceEgp ?? ''}
        placeholder="غير محدد" onChange={(e) => set({ pricing: { ...(form.pricing ?? EMPTY_PRICING), featuredSlotPriceEgp: e.target.value === '' ? null : Number(e.target.value) } })} />
      <label htmlFor="price-banner">بانر العروض في الرئيسية، شهريًا (جنيه)</label>
      <input id="price-banner" type="number" min={0} inputMode="numeric" value={form.pricing?.bannerPriceEgp ?? ''}
        placeholder="غير محدد" onChange={(e) => set({ pricing: { ...(form.pricing ?? EMPTY_PRICING), bannerPriceEgp: e.target.value === '' ? null : Number(e.target.value) } })} />
      <label htmlFor="price-fee">الحجز المباشر، لكل حجز مؤكد (جنيه)</label>
      <input id="price-fee" type="number" min={0} inputMode="numeric" value={form.pricing?.bookingFeeEgp ?? ''}
        placeholder="غير محدد" onChange={(e) => set({ pricing: { ...(form.pricing ?? EMPTY_PRICING), bookingFeeEgp: e.target.value === '' ? null : Number(e.target.value) } })} />
      <label htmlFor="price-cap">أقصى مبلغ شهري من رسم الحجز (جنيه)</label>
      <input id="price-cap" type="number" min={0} inputMode="numeric" value={form.pricing?.bookingFeeCapEgp ?? ''}
        placeholder="غير محدد" onChange={(e) => set({ pricing: { ...(form.pricing ?? EMPTY_PRICING), bookingFeeCapEgp: e.target.value === '' ? null : Number(e.target.value) } })} />
      <label htmlFor="price-free">الحجز المباشر مجاني لحد ما عدد العيادات اللي بتحجز أونلاين يوصل</label>
      <input id="price-free" type="number" min={0} inputMode="numeric" value={form.pricing?.freeBookingUntilClinics ?? ''}
        placeholder="غير محدد" onChange={(e) => set({ pricing: { ...(form.pricing ?? EMPTY_PRICING), freeBookingUntilClinics: e.target.value === '' ? null : Number(e.target.value) } })} />
      <p className="hint">ده رقم عيّناه احنا (10 عيادات)، ومش سعر: عايزه يتغيّر من غير نشر.</p>

      <button type="button" disabled={saving} onClick={() => void save()}>{saving ? 'بيتحفظ…' : 'احفظ الرئيسية'}</button>
      {form.updatedAt && <p className="hint">آخر تعديل: {new Date(form.updatedAt).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' })}</p>}
    </div>}
  </div>;
}
