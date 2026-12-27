'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * «صفحات القانون»: whether the site shows the privacy page, the terms and the account-deletion page.
 *
 * The words of every page are in the «النصوص» tab, so this screen owns the one thing that is not a sentence: is the page
 * up. A page that is off says it is being revised and offers the way to ask, instead of a silent 404, and it drops out
 * of the sitemap so search does not send anyone to a page that only says «متوقفة». Every save is audited page by page.
 */
type Doc = 'privacy' | 'terms' | 'deletion';
type PageRow = { doc: Doc; published: boolean; isDefault: boolean };
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

const NAMES: Record<Doc, string> = {
  privacy: 'سياسة الخصوصية',
  terms: 'شروط الاستخدام',
  deletion: 'طلب حذف الحساب',
};

const PATHS: Record<Doc, string> = { privacy: '/privacy', terms: '/terms', deletion: '/delete-account' };

const ORDER: Doc[] = ['privacy', 'terms', 'deletion'];

export default function LegalPublishPanel({ call }: { call: Call }) {
  const [pages, setPages] = useState<PageRow[]>([]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setErr('');
      const r = await call('/manage/legal-settings', 'GET', undefined, signal);
      if (signal?.aborted) return;
      setBusy(false);
      if (!r.ok) {
        setErr('مقدرتش أجيب صفحات القانون. جرّب تحديث الصفحة.');
        return;
      }
      const data = r.data as { pages?: PageRow[] };
      const rows = Array.isArray(data.pages) ? data.pages : [];
      setPages(ORDER.map((doc) => rows.find((row) => row.doc === doc) ?? { doc, published: true, isDefault: true }));
    },
    [call],
  );

  // The panel is dropped as the desk moves between sections: its read goes with it.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const isOn = (doc: Doc) => pages.find((row) => row.doc === doc)?.published ?? true;

  const toggle = (doc: Doc) => setPages((rows) => rows.map((row) => (row.doc === doc ? { ...row, published: !row.published } : row)));

  async function save() {
    setMsg('');
    setErr('');
    setSaving(true);
    const r = await call('/manage/legal-settings', 'PATCH', {
      privacy: isOn('privacy'),
      terms: isOn('terms'),
      deletion: isOn('deletion'),
      reason: reason.trim() || null,
    });
    setSaving(false);
    if (!r.ok) {
      setErr('الحفظ فشل. جرّب تاني.');
      return;
    }
    const data = r.data as { changed?: number; pages?: PageRow[] };
    if (Array.isArray(data.pages)) setPages(data.pages);
    setReason('');
    setMsg(data.changed ? 'اتحفظ. الصفحة اللي وقفتها بقت تقول إنها متوقفة، ومش في خريطة الموقع.' : 'مفيش حاجة اتغيرت، فمفيش حاجة اتسجلت.');
  }

  const hidden = ORDER.filter((doc) => !isOn(doc));

  return (
    <div>
      <div className="section-heading">
        <h2>صفحات القانون</h2>
        <span>كل صفحة هنا مفتوحة افتراضيًا. اللي تقفلها بتقول للزائر إنها متوقفة مؤقتًا، وبتخرج من خريطة الموقع</span>
      </div>
      {err && <p className="error">{err}</p>}
      {msg && <p className="ok">{msg}</p>}
      <div className="manage-form">
        {busy ? (
          <p>بنحمّل…</p>
        ) : (
          <>
            {ORDER.map((doc) => (
              <label key={doc} style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44 }}>
                <input type="checkbox" checked={isOn(doc)} aria-label={`${NAMES[doc]} منشورة`} onChange={() => toggle(doc)} />
                <span>
                  {NAMES[doc]} {/* المسار إنجليزي، فبيتعزل لوحده: من غير كده الأقواس بتتقلب حواليه في سطر عربي */}
                  <span className="hint" dir="ltr">
                    ({PATHS[doc]})
                  </span>
                </span>
              </label>
            ))}
            <label htmlFor="legal-reason">سبب التغيير</label>
            <input
              id="legal-reason"
              value={reason}
              maxLength={300}
              placeholder="مثال: مراجعة قانونية داخلية"
              onChange={(e) => setReason(e.target.value)}
            />
            <p className="hint">
              {hidden.length ? `متوقف دلوقتي: ${hidden.map((doc) => NAMES[doc]).join('، ')}.` : 'التلات صفحات مفتوحة.'} نصوص الصفحات نفسها
              في تاب «النصوص».
            </p>
            <button type="button" disabled={saving} onClick={() => void save()}>
              {saving ? 'بيتحفظ…' : 'احفظ'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
