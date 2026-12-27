'use client';

import { useCallback, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';

/**
 * «تحكم الموقع»: the site's colours and its logo, written by him.
 *
 * Every choice is a colour the site already uses somewhere, so he is changing a surface he can see rather than a
 * stylesheet: the primary teal of the buttons and links, the dark end used for headings, the gold of the one action, the
 * page and the band, and the two ends of the gradient that carries the hero, the numbers and the footer.
 *
 * The ratio beside each swatch is measured, not estimated: it is the same arithmetic the stylesheet was written with,
 * and the API refuses a colour that would make the text on it unreadable. He still chooses; the site just never becomes
 * unreadable in the process.
 */
type AppearanceKey = 'brandColor' | 'brandDarkColor' | 'accentColor' | 'pageColor' | 'bandColor' | 'gradientStart' | 'gradientEnd';
type Appearance = Record<AppearanceKey, string> & { logoUrl: string | null };
type Ratio = { key: AppearanceKey; against: string; ratio: number; min: number };
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

const KEYS: AppearanceKey[] = ['brandColor', 'brandDarkColor', 'accentColor', 'pageColor', 'bandColor', 'gradientStart', 'gradientEnd'];
const HINTS: Record<AppearanceKey, string> = {
  brandColor: 'اللون الأساسي: الأزرار والروابط والعلامة.',
  brandDarkColor: 'الغامق منه: العناوين والجراديانت.',
  accentColor: 'لون الأكشن الواحد: «احجز موعدًا» و«ابحث».',
  pageColor: 'خلفية كل الصفحات.',
  bandColor: 'الشريط اللي بيقف عليه عنوان كل قسم.',
  gradientStart: 'أول لون في الهيرو والفوتر والأرقام.',
  gradientEnd: 'آخر لون في الجراديانت.',
};

export default function SiteAppearancePanel({ call }: { call: Call }) {
  const [look, setLook] = useState<Appearance | null>(null);
  const [ratios, setRatios] = useState<Ratio[]>([]);
  const [defaults, setDefaults] = useState<Appearance | null>(null);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setErr('');
      const r = await call('/manage/site-appearance', 'GET', undefined, signal);
      if (signal?.aborted) return;
      setBusy(false);
      if (!r.ok) {
        setErr('مقدرتش أجيب ألوان الموقع. جرّب تحديث الصفحة.');
        return;
      }
      const data = r.data as Appearance & { defaults?: Appearance; contrast?: Ratio[] };
      setLook({ ...data, logoUrl: data.logoUrl ?? null });
      setDefaults(data.defaults ?? null);
      setRatios(Array.isArray(data.contrast) ? data.contrast : []);
    },
    [call],
  );

  useCancelledRead(load);

  async function save() {
    if (!look) return;
    setMsg('');
    setErr('');
    setSaving(true);
    const body: Record<string, string | null> = {};
    for (const key of KEYS) body[key] = look[key];
    body.logoUrl = look.logoUrl ?? '';
    const r = await call('/manage/site-appearance', 'PATCH', body);
    setSaving(false);
    if (!r.ok) {
      const detail = (r.data as { message?: string | string[] })?.message;
      setErr(Array.isArray(detail) ? detail[0] : detail || 'الحفظ فشل. جرّب تاني.');
      return;
    }
    const saved = r.data as Appearance & { contrast?: Ratio[] };
    setLook({ ...saved, logoUrl: saved.logoUrl ?? null });
    setRatios(Array.isArray(saved.contrast) ? saved.contrast : []);
    setMsg('اتحفظ. الألوان بقت على كل صفحات الموقع، من غير deploy.');
  }

  const set = (key: AppearanceKey, value: string) => setLook((rows) => (rows ? { ...rows, [key]: value } : rows));
  const ratioOf = (key: AppearanceKey) => ratios.find((r) => r.key === key);

  return (
    <div>
      <div className="section-heading">
        <h2>الشكل والهوية</h2>
        <span>الألوان والشعار من هنا، والموقع كله بيتبعهم</span>
      </div>
      {err && <p className="error">{err}</p>}
      {msg && <p className="ok">{msg}</p>}
      {busy || !look ? (
        <p>بنحمّل…</p>
      ) : (
        <div className="manage-form">
          {KEYS.map((key) => {
            const ratio = ratioOf(key);
            return (
              <div
                key={key}
                style={{
                  display: 'flex',
                  gap: 10,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  paddingBlock: 8,
                  borderBlockEnd: '1px solid var(--c-line)',
                }}
              >
                <input
                  type="color"
                  aria-label={`لون ${key}`}
                  value={look[key]}
                  onChange={(e) => set(key, e.target.value.toUpperCase())}
                  style={{ width: 52, height: 40, padding: 2 }}
                />
                <input
                  aria-label={`قيمة ${key}`}
                  dir="ltr"
                  value={look[key]}
                  maxLength={7}
                  onChange={(e) => set(key, e.target.value.toUpperCase())}
                  style={{ width: 110, fontFamily: 'monospace' }}
                />
                <span style={{ flex: '1 1 160px', fontSize: 'var(--fs-small)' }}>{HINTS[key]}</span>
                {ratio && (
                  <span
                    dir="ltr"
                    style={{ fontSize: 'var(--fs-micro)', color: ratio.ratio >= ratio.min ? 'var(--c-success)' : 'var(--c-danger)' }}
                  >
                    {ratio.ratio}:1
                  </span>
                )}
                {defaults && look[key] !== defaults[key] && (
                  <button type="button" onClick={() => set(key, defaults[key])}>
                    الأصلي
                  </button>
                )}
              </div>
            );
          })}
          <label htmlFor="logo-url" style={{ marginBlockStart: 12 }}>
            رابط الشعار (اختياري)
          </label>
          <input
            id="logo-url"
            dir="ltr"
            value={look.logoUrl ?? ''}
            onChange={(e) => setLook({ ...look, logoUrl: e.target.value })}
            placeholder="https://…"
          />
          <p className="hint">لو سيبه فاضي، العلامة المرسومة في الكود هي اللي تظهر. لازم يبدأ بـ https ويفضل مربع أو أفقي قصير.</p>
          <button type="button" disabled={saving} onClick={() => void save()}>
            {saving ? 'بيتحفظ…' : 'احفظ الشكل'}
          </button>
        </div>
      )}
    </div>
  );
}
