'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * «خطط العيادة»: the trial length, the three levels and what each one costs a month.
 *
 * Everything here used to be a sentence in the code: the names on the clinic's card, the lines that describe a level,
 * the length of a trial, and whether a price could show on the site. Now the panel is the only way in — no deploy, no
 * second screen — and every save is written to the change log field by field, with the value before and after and the
 * reason he typed.
 *
 * A price left empty is «غير محدد» and stays that way: the panel never fills in a number he did not write, because a
 * price on this screen is what a clinic will be asked to pay.
 */
type Level = {
  plan: string;
  nameAr: string;
  featuresAr: string;
  monthlyPriceEgp: number | null;
  nameIsDefault?: boolean;
  featuresIsDefault?: boolean;
  priceIsSet?: boolean;
};
type Revenue = {
  perPlan: { plan: string; nameAr: string; clinics: number; monthlyPriceEgp: number | null }[];
  expectedMonthlyEgp: number;
  missingPrice: string[];
};
type Settings = {
  revenue?: Revenue;
  trialDays: number;
  trialDaysDefault?: number;
  trialDaysIsDefault?: boolean;
  showPricesOnSite: boolean;
  levels: Level[];
  limits?: { trialDaysMin?: number; trialDaysMax?: number; priceMaxEgp?: number; nameMax?: number; featuresMax?: number };
};
type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;

/** The row's own label, fixed, so a level keeps its place on the screen whatever he renames it to. */
const ROW_AR: Record<string, string> = {
  FREE: 'المستوى المجاني',
  TIER_1: 'المستوى الأول',
  TIER_2: 'المستوى الثاني',
};
const ORDER = ['FREE', 'TIER_1', 'TIER_2'];

type Draft = { plan: string; nameAr: string; featuresAr: string; price: string };

const errOf = (data: unknown): string => {
  const body = data as { message?: unknown } | null;
  const message = body?.message;
  if (Array.isArray(message)) return String(message[0] ?? 'الحفظ فشل.');
  return typeof message === 'string' && message ? message : 'الحفظ فشل. جرّب تاني.';
};

const priceAr = (price: number | null): string => (typeof price === 'number' ? `${price} جنيه في الشهر` : 'غير محدد');

export default function PlanSettingsPanel({ call }: { call: Call }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [trialDays, setTrialDays] = useState('');
  const [showPrices, setShowPrices] = useState(false);
  const [rows, setRows] = useState<Draft[]>([]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const apply = useCallback((data: Settings) => {
    setSettings(data);
    setTrialDays(data.trialDaysIsDefault ? '' : String(data.trialDays ?? ''));
    setShowPrices(Boolean(data.showPricesOnSite));
    setRows(
      ORDER.map((plan) => {
        const level = data.levels?.find((row) => row.plan === plan);
        return {
          plan,
          nameAr: level?.nameAr ?? '',
          featuresAr: level?.featuresAr ?? '',
          price: typeof level?.monthlyPriceEgp === 'number' ? String(level.monthlyPriceEgp) : '',
        };
      }),
    );
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setErr('');
    const r = await call('/manage/plan-settings');
    setBusy(false);
    if (!r.ok) {
      setErr('مقدرتش أجيب إعدادات الخطط. جرّب تحديث الصفحة.');
      return;
    }
    apply(r.data as Settings);
  }, [call, apply]);

  /**
   * The screen is read once, when it opens. `call` is a new function on every render of the panel around it, so an
   * effect that followed it would read again after every save: the confirmation he just got would be wiped, and
   * anything he had typed but not saved would be replaced by the server's copy.
   */
  const read = useRef(false);
  useEffect(() => {
    if (read.current) return;
    read.current = true;
    void load();
  }, [load]);

  const setRow = (plan: string, patch: Partial<Draft>) =>
    setRows((current) => current.map((row) => (row.plan === plan ? { ...row, ...patch } : row)));

  /** A price that moved since the screen was loaded is what the API insists on a reason for. */
  const priceMoved = () =>
    rows.some((row) => {
      const saved = settings?.levels?.find((level) => level.plan === row.plan);
      const savedPrice = typeof saved?.monthlyPriceEgp === 'number' ? String(saved.monthlyPriceEgp) : '';
      return row.price.trim() !== savedPrice;
    });

  async function save() {
    setMsg('');
    setErr('');
    const numbers = rows.map((row) => ({ ...row, price: row.price.trim() }));
    const bad = numbers.find((row) => row.price !== '' && !/^\d+$/.test(row.price));
    if (bad) {
      setErr(`سعر ${ROW_AR[bad.plan]} لازم يكون رقم صحيح بالجنيه، أو تسيبه فاضي يعني «غير محدد».`);
      return;
    }
    if (priceMoved() && !reason.trim()) {
      setErr('غيّرت سعر مستوى. اكتب السبب الأول، بيتسجل في سجل المراجعة مع القيمة القديمة والجديدة.');
      return;
    }
    setSaving(true);
    const body = {
      trialDays: trialDays.trim() === '' ? null : Number(trialDays),
      showPricesOnSite: showPrices,
      levels: numbers.map((row) => ({
        plan: row.plan,
        nameAr: row.nameAr,
        featuresAr: row.featuresAr,
        monthlyPriceEgp: row.price === '' ? null : Number(row.price),
      })),
      reason: reason.trim() || undefined,
    };
    const r = await call('/manage/plan-settings', 'PATCH', body);
    setSaving(false);
    if (!r.ok) {
      setErr(errOf(r.data));
      return;
    }
    apply(r.data as Settings);
    setReason('');
    const changed = (r.data as { changed?: number }).changed ?? 0;
    setMsg(changed ? `اتحفظ. ${changed} تغيير اتسجل في سجل المراجعة.` : 'مفيش تغيير عن اللي كان محفوظ.');
  }

  const revenue = settings?.revenue;
  const min = settings?.limits?.trialDaysMin ?? 1;
  const max = settings?.limits?.trialDaysMax ?? 365;

  return (
    <div>
      <div className="section-heading">
        <h2>خطط العيادة والتجربة</h2>
        <span>مدة التجربة، أسماء المستويات ومزاياها، وسعر كل مستوى شهريًا — كلها من هنا، من غير كود</span>
      </div>
      {err && <p className="error">{err}</p>}
      {msg && <p className="ok">{msg}</p>}
      {busy ? (
        <p>بنحمّل…</p>
      ) : (
        <div className="manage-form">
          <label htmlFor="plan-trial-days">مدة التجربة للعيادة (بالأيام)</label>
          <input
            id="plan-trial-days"
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            value={trialDays}
            placeholder={String(settings?.trialDaysDefault ?? 28)}
            onChange={(e) => setTrialDays(e.target.value)}
            aria-label="مدة التجربة للعيادة (بالأيام)"
          />
          <p className="hint">
            الافتراضي {settings?.trialDaysDefault ?? 28} يوم، وسيبها فاضية ترجع ليه. الرقم ده هو اللي بتقوله للعيادة عن مدة التجربة، ومش
            بيقفل حاجة لوحده.
          </p>

          <label style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44 }}>
            <input
              type="checkbox"
              checked={showPrices}
              onChange={(e) => setShowPrices(e.target.checked)}
              aria-label="إظهار الأسعار على الموقع"
            />
            <span>إظهار الأسعار على الموقع</span>
          </label>
          <p className="hint">
            مقفول افتراضيًا لأن الأسعار لسه مش نهائية: وهو مقفول، مفيش سعر بيوصل الموقع. أول ما تشغله، السعر المحفوظ لكل مستوى يظهر على
            الموقع.
          </p>

          {rows.map((row) => {
            const saved = settings?.levels?.find((level) => level.plan === row.plan);
            return (
              <fieldset key={row.plan} className="clinic-plan" data-plan-level={row.plan} style={{ marginBottom: 14 }}>
                <legend>
                  <strong>{ROW_AR[row.plan]}</strong>
                </legend>
                <label>
                  الاسم اللي يظهر
                  <input
                    aria-label={`اسم المستوى — ${ROW_AR[row.plan]}`}
                    value={row.nameAr}
                    maxLength={settings?.limits?.nameMax ?? 80}
                    onChange={(e) => setRow(row.plan, { nameAr: e.target.value })}
                    style={{ minWidth: 200, padding: 6 }}
                  />
                </label>
                <label>
                  المزايا (نص عربي يظهر في كارت العيادة ورسالة الرفض)
                  <textarea
                    aria-label={`مزايا المستوى — ${ROW_AR[row.plan]}`}
                    value={row.featuresAr}
                    rows={2}
                    maxLength={settings?.limits?.featuresMax ?? 600}
                    onChange={(e) => setRow(row.plan, { featuresAr: e.target.value })}
                    style={{ minWidth: 320, padding: 6 }}
                  />
                </label>
                <label>
                  السعر الشهري (جنيه)
                  <input
                    aria-label={`سعر المستوى — ${ROW_AR[row.plan]}`}
                    inputMode="numeric"
                    value={row.price}
                    placeholder="غير محدد"
                    onChange={(e) => setRow(row.plan, { price: e.target.value })}
                    style={{ minWidth: 140, padding: 6 }}
                  />
                </label>
                <span className="hint">
                  المحفوظ دلوقتي: {priceAr(typeof saved?.monthlyPriceEgp === 'number' ? saved.monthlyPriceEgp : null)}
                  {showPrices ? ' — بيظهر على الموقع.' : ' — مش بيظهر على الموقع.'}
                </span>
              </fieldset>
            );
          })}

          {revenue && (
            <p className="hint" data-plan-revenue>
              الإيراد المتوقع شهريًا من الخطط: {revenue.expectedMonthlyEgp} جنيه، على عدد العيادات اللي على كل مستوى دلوقتي وأسعار المستويات
              اللي ليها سعر. {revenue.perPlan.map((row) => `${row.nameAr}: ${row.clinics}`).join(' — ')}
              {revenue.missingPrice.length > 0 &&
                ` — ناقص: ${revenue.missingPrice.map((plan) => ROW_AR[plan] ?? plan).join(' و')} عليه عيادات وسعره غير محدد.`}
            </p>
          )}

          <label htmlFor="plan-reason">سبب التغيير</label>
          <input
            id="plan-reason"
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
            placeholder="مطلوب لو غيّرت سعر مستوى"
            aria-label="سبب التغيير"
          />
          <p className="hint">كل بند بيتغيّر بيتسجل لوحده في سجل المراجعة: مين غيّره، القيمة قبل وبعد، والسبب.</p>
          <button type="button" className="admin-submit" disabled={saving} onClick={() => void save()}>
            {saving ? 'بيتحفظ…' : 'احفظ'}
          </button>
        </div>
      )}
    </div>
  );
}
