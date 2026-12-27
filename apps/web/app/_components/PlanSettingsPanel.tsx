'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { serverErrorText } from '../_lib/server-error';

/**
 * «خطط العيادة»: the trial length and the three levels, with the words each level shows.
 *
 * Everything here used to be a sentence in the code: the names on the clinic's card, the lines that describe a level,
 * and the length of a trial. Now the panel is the only way in — no deploy, no second screen — and every save is written
 * to the change log field by field, with the value before and after and the reason he typed.
 *
 * A level carries no price. The price of a package, and the switch that decides whether a price may appear on the site,
 * are in «المراحل والميزات» — one number, one home.
 */
type Level = {
  plan: string;
  nameAr: string;
  featuresAr: string;
  nameIsDefault?: boolean;
  featuresIsDefault?: boolean;
};
type Settings = {
  trialDays: number;
  trialDaysDefault?: number;
  trialDaysIsDefault?: boolean;
  levels: Level[];
  limits?: { trialDaysMin?: number; trialDaysMax?: number; nameMax?: number; featuresMax?: number };
};
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

/** The row's own label, fixed, so a level keeps its place on the screen whatever he renames it to. */
const ROW_AR: Record<string, string> = {
  FREE: 'المستوى المجاني',
  TIER_1: 'المستوى الأول',
  TIER_2: 'المستوى الثاني',
};
const ORDER = ['FREE', 'TIER_1', 'TIER_2'];

type Draft = { plan: string; nameAr: string; featuresAr: string };

const errOf = (data: unknown): string => serverErrorText(data, 'الحفظ فشل. جرّب تاني.');

export default function PlanSettingsPanel({ call }: { call: Call }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [trialDays, setTrialDays] = useState('');
  const [rows, setRows] = useState<Draft[]>([]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const apply = useCallback((data: Settings) => {
    setSettings(data);
    setTrialDays(data.trialDaysIsDefault ? '' : String(data.trialDays ?? ''));
    setRows(
      ORDER.map((plan) => {
        const level = data.levels?.find((row) => row.plan === plan);
        return {
          plan,
          nameAr: level?.nameAr ?? '',
          featuresAr: level?.featuresAr ?? '',
        };
      }),
    );
  }, []);

  const callRef = useRef(call);
  callRef.current = call;
  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setErr('');
      const r = await callRef.current('/manage/plan-settings', 'GET', undefined, signal);
      if (signal?.aborted) return;
      setBusy(false);
      if (!r.ok) {
        setErr('مقدرتش أجيب إعدادات الخطط. جرّب تحديث الصفحة.');
        return;
      }
      apply(r.data as Settings);
    },
    [apply],
  );

  /**
   * The screen is read once, when it opens. `call` is a new function on every render of the panel around it, so an
   * effect that followed it would read again after every save: the confirmation he just got would be wiped, and
   * anything he had typed but not saved would be replaced by the server's copy.
   */
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const setRow = (plan: string, patch: Partial<Draft>) =>
    setRows((current) => current.map((row) => (row.plan === plan ? { ...row, ...patch } : row)));

  async function save() {
    setMsg('');
    setErr('');
    setSaving(true);
    const body = {
      trialDays: trialDays.trim() === '' ? null : Number(trialDays),
      levels: rows.map((row) => ({
        plan: row.plan,
        nameAr: row.nameAr,
        featuresAr: row.featuresAr,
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

  const min = settings?.limits?.trialDaysMin ?? 1;
  const max = settings?.limits?.trialDaysMax ?? 365;

  return (
    <div>
      <div className="section-heading">
        <h2>خطط العيادة والتجربة</h2>
        <span>مدة التجربة، وأسماء المستويات ومزاياها — كلها من هنا، من غير كود. السعر ومفتاح إظهار الأسعار في «المراحل والميزات»</span>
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

          <p className="hint">
            السعر الشهري لم بقى هنا: بيكتب في «المراحل والميزات» مع مفتاح «إظهار الأسعار على الموقع»، عشان الرقم اللي العيادة بتشوفه يكون في
            مكان واحد بس. المستويات هنا للتقسيم الداخلي والتقارير والكارت.
          </p>

          {rows.map((row) => {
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
              </fieldset>
            );
          })}

          <label htmlFor="plan-reason">سبب التغيير</label>
          <input
            id="plan-reason"
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
            placeholder="اختياري، وبيتسجل في سجل المراجعة"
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
