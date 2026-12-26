'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, errOf } from '../shared';
import type { Json } from '../types';
import {
  nextSlotLabel,
  specialtyCopy,
  specialtyKey,
  specialtyPath,
  specialtyVillageCopy,
  specialtyVillageKey,
  specialtyVillagePath,
  seoTextTemplates,
  type PageCopy,
  type SeoPageOverride,
  type SpecialtyFacts,
  type SeoTextTemplates,
  type SpecialtyGroupInfo,
} from '../../../_lib/seo-pages';

/**
 * «ظهورك على جوجل»: the words every collection page shows Google, written by the owner.
 *
 * A page nobody touched reads the words the site writes itself, built from the directory's own numbers: how many
 * places, in how many villages, and the nearest appointment anyone can book. This screen shows him those words as the
 * page renders them today, lets him replace any of them, and shows the result the way Google shows it, so he can see a
 * title that will be cut or a description that will not fit before he saves rather than after.
 *
 * An empty field is not an empty page: it means «read the words the site writes», which is also how he goes back after
 * changing one. The count under each page is the count its words are built from, read from the directory itself, so
 * nothing here can promise a number the page would not say.
 */

/** One section as the panel reads it: what the page knows about itself, and the villages it holds places in. */
type FactsRow = {
  key: string;
  nameAr: string;
  kind: 'SPECIALITY' | 'PLACE_TYPE';
  count: number;
  nextSlotAt: string | null;
  villages: Array<{ nameAr: string; count: number; nextSlotAt: string | null }>;
};

const FIELDS = [
  { field: 'titleAr', label: 'عنوان الصفحة', hint: 'اللي بيظهر كعنوان أزرق في نتيجة جوجل. الأفضل ٦٠ حرف أو أقل.', max: 120, rows: 1 },
  { field: 'descriptionAr', label: 'الوصف', hint: 'السطرين اللي تحت العنوان. الأفضل ١٦٠ حرف أو أقل.', max: 320, rows: 3 },
  { field: 'keywordsAr', label: 'الكلمات المفتاحية', hint: 'الكلمات اللي بتوصف الصفحة، بينهم فاصلة.', max: 300, rows: 2 },
  { field: 'headingAr', label: 'العنوان الكبير في الصفحة', hint: 'الـ h1 اللي الزائر بيقراه أول ما يفتح.', max: 120, rows: 1 },
  { field: 'introAr', label: 'المقدمة', hint: 'الفقرة اللي تحت العنوان الكبير.', max: 900, rows: 4 },
] as const;

type FieldName = (typeof FIELDS)[number]['field'];

/** The page being edited: which address it is, and the words it would render right now. */
type Editing = { key: string; path: string; copy: PageCopy; saved: SeoPageOverride };

export function SeoTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [rows, setRows] = useState<FactsRow[]>([]);
  const [saved, setSaved] = useState<Record<string, SeoPageOverride>>({});
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [openGroup, setOpenGroup] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [draft, setDraft] = useState<Record<FieldName, string>>({
    titleAr: '',
    descriptionAr: '',
    keywordsAr: '',
    headingAr: '',
    introAr: '',
  });
  const [noindex, setNoindex] = useState(false);
  const [busy, setBusy] = useState(false);
  /** The shared sentences from «النصوص», so the preview below reads exactly what the page reads. */
  const [templates, setTemplates] = useState<SeoTextTemplates | undefined>(undefined);
  const [error, setError] = useState('');
  /** The site's own host, read from the browser: a preview that shows a made-up address is a preview that lies. */
  const [host, setHost] = useState('');
  useEffect(() => setHost(window.location.host), []);

  const load = useCallback(async () => {
    const [facts, pages, texts] = await Promise.all([api('/manage/seo-pages/pages'), api('/manage/seo-pages'), api('/public/texts')]);
    if (texts.ok)
      setTemplates(seoTextTemplates(((texts.data as { texts?: Record<string, string> }).texts ?? {}) as Record<string, string>));
    if (facts.ok) {
      const data = facts.data as { items?: FactsRow[] };
      setRows(Array.isArray(data.items) ? data.items : []);
    }
    if (pages.ok) {
      const data = pages.data as { pages?: Record<string, SeoPageOverride>; updatedAt?: string | null };
      setSaved(data.pages ?? {});
      setUpdatedAt(data.updatedAt ?? null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  /** The words one section page renders: the site's own, with whatever he saved laid over them. */
  const copyOfGroup = useCallback(
    (row: FactsRow): PageCopy => {
      const group: SpecialtyGroupInfo = { key: row.key, nameAr: row.nameAr, count: row.count, kind: row.kind };
      const facts: SpecialtyFacts = {
        group,
        count: row.count,
        villages: row.villages.map((village) => ({ nameAr: village.nameAr, count: village.count })),
        nextSlotLabel: nextSlotLabel([row.nextSlotAt]),
      };
      return specialtyCopy(facts, saved[specialtyKey(row.key)], templates);
    },
    [saved, templates],
  );

  /** The words one village page renders, the same way. */
  const copyOfVillage = useCallback(
    (row: FactsRow, village: { nameAr: string; count: number; nextSlotAt: string | null }): PageCopy => {
      const group: SpecialtyGroupInfo = { key: row.key, nameAr: row.nameAr, count: row.count, kind: row.kind };
      const facts: SpecialtyFacts = {
        group,
        count: village.count,
        villages: [],
        nextSlotLabel: nextSlotLabel([village.nextSlotAt]),
      };
      return specialtyVillageCopy(facts, village.nameAr, saved[specialtyVillageKey(row.key, village.nameAr)], templates);
    },
    [saved, templates],
  );

  /** Open one page in the editor: its fields start from what he saved, and its preview from what it renders now. */
  const open = (key: string, path: string, copy: PageCopy) => {
    const mine = saved[key] ?? {};
    setEditing({ key, path, copy, saved: mine });
    setDraft({
      titleAr: mine.titleAr ?? '',
      descriptionAr: mine.descriptionAr ?? '',
      keywordsAr: mine.keywordsAr ?? '',
      headingAr: mine.headingAr ?? '',
      introAr: mine.introAr ?? '',
    });
    setNoindex(mine.isIndexable === false);
    setError('');
  };

  /** What the page will say once this save lands: his words where he wrote them, the site's where he left them empty. */
  const preview = useMemo<PageCopy | null>(() => {
    if (!editing) return null;
    const over: SeoPageOverride = {};
    for (const { field } of FIELDS) {
      const text = draft[field].trim();
      if (text) over[field] = text;
    }
    if (noindex) over.isIndexable = false;
    const base = editing.copy;
    return {
      title: over.titleAr ?? base.title,
      description: over.descriptionAr ?? base.description,
      keywords: over.keywordsAr ?? base.keywords,
      heading: over.headingAr ?? base.heading,
      intro: over.introAr ?? base.intro,
      isIndexable: over.isIndexable === false ? false : base.isIndexable,
    };
  }, [editing, draft, noindex]);

  const save = async () => {
    if (!editing || busy) return;
    setBusy(true);
    setError('');
    const body: Record<string, unknown> = { pageKey: editing.key };
    for (const { field } of FIELDS) body[field] = draft[field].trim();
    // Only a page he switched off sends the flag: leaving it out keeps the page as the site decides, which is indexable
    // when the page has something on it. That is what «رجوع للافتراضي» has to restore.
    if (noindex) body.isIndexable = false;
    const r = await api('/manage/seo-pages', 'PUT', body);
    setBusy(false);
    if (!r.ok) {
      setError(errOf(r.data as Json));
      return;
    }
    const data = r.data as { pages?: Record<string, SeoPageOverride>; updatedAt?: string | null };
    setSaved(data.pages ?? {});
    setUpdatedAt(data.updatedAt ?? null);
    setMsg('اتحفظ. الصفحة هتظهر بالكلام الجديد في أقرب دقيقة.');
  };

  const reset = async () => {
    if (!editing || busy) return;
    setDraft({ titleAr: '', descriptionAr: '', keywordsAr: '', headingAr: '', introAr: '' });
    setNoindex(false);
    await save();
  };

  return (
    <>
      <h2>ظهورك على جوجل</h2>
      <p style={{ maxWidth: 760, lineHeight: 1.8 }}>
        كل صفحة تخصص وصفحة تخصص في قرية ليها عنوان ووصف وكلمات مفتاحية. لو مكتبتش حاجة، الصفحة بتكتب كلامها من بيانات الدليل نفسه (عدد
        الأماكن والقرى وأقرب ميعاد متاح). اللي بتكتبه هنا بيغلب كلام الموقع، وأي خانة تسيبها فاضية ترجع لكلام الموقع.
      </p>
      {updatedAt && <p style={{ fontSize: 12, color: '#666' }}>آخر تعديل: {new Date(updatedAt).toLocaleString('ar-EG')}</p>}

      {!rows.length && <p>بتقرا الصفحات...</p>}

      {rows.map((row) => {
        const copy = copyOfGroup(row);
        const openNow = openGroup === row.key;
        return (
          <div key={row.key} className="manage-panel" style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 15 }}>{row.nameAr}</strong>
              <span style={{ fontSize: 12, color: '#666' }}>
                {row.count} {row.count === 1 ? 'مكان' : 'أماكن'} · {row.villages.length} قرية
              </span>
              {saved[specialtyKey(row.key)] && <span style={{ fontSize: 12, color: '#0a7' }}>مكتوبة بيدك</span>}
              {!copy.isIndexable && <span style={{ fontSize: 12, color: '#b60' }}>مش بتظهر في جوجل</span>}
              <button type="button" className="btn-secondary" onClick={() => open(specialtyKey(row.key), specialtyPath(row), copy)}>
                تعديل الكلام
              </button>
              <button type="button" className="btn-secondary" onClick={() => setOpenGroup(openNow ? '' : row.key)}>
                {openNow ? 'اقفل القرى' : `قرى (${row.villages.length})`}
              </button>
            </div>
            {openNow && (
              <div style={{ marginTop: 8, paddingInlineStart: 14, borderInlineStart: '2px solid #ddd' }}>
                {!row.villages.length && <p style={{ fontSize: 13 }}>مفيش قرى فيها أماكن في القسم ده.</p>}
                {row.villages.map((village) => {
                  const villageCopy = copyOfVillage(row, village);
                  return (
                    <div
                      key={village.nameAr}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 0', flexWrap: 'wrap' }}
                    >
                      <span>{village.nameAr}</span>
                      <span style={{ fontSize: 12, color: '#666' }}>
                        {village.count} {village.count === 1 ? 'مكان' : 'أماكن'}
                      </span>
                      {saved[specialtyVillageKey(row.key, village.nameAr)] && (
                        <span style={{ fontSize: 12, color: '#0a7' }}>مكتوبة بيدك</span>
                      )}
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() =>
                          open(specialtyVillageKey(row.key, village.nameAr), specialtyVillagePath(row, village.nameAr), villageCopy)
                        }
                      >
                        تعديل الكلام
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      {editing && preview && (
        <div className="manage-panel" style={{ marginTop: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0 }}>تعديل صفحة</h3>
            <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>
              اقفل
            </button>
          </div>
          <p style={{ fontSize: 12, color: '#666', direction: 'ltr', textAlign: 'start' }}>{editing.path}</p>

          {FIELDS.map(({ field, label, hint, max, rows: lines }) => (
            <label key={field} style={{ display: 'block', marginTop: 12 }}>
              <span style={{ display: 'block', fontWeight: 600 }}>{label}</span>
              <span style={{ display: 'block', fontSize: 12, color: '#666', marginBottom: 4 }}>{hint}</span>
              <textarea
                aria-label={label}
                rows={lines}
                maxLength={max}
                value={draft[field]}
                placeholder={
                  editing.copy[
                    field === 'titleAr'
                      ? 'title'
                      : field === 'descriptionAr'
                        ? 'description'
                        : field === 'keywordsAr'
                          ? 'keywords'
                          : field === 'headingAr'
                            ? 'heading'
                            : 'intro'
                  ]
                }
                onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
                style={{ width: '100%', padding: 8, fontFamily: 'inherit' }}
              />
              <span style={{ fontSize: 12, color: draft[field].length > max ? '#b00' : '#666' }}>
                {draft[field].trim().length} / {max}
              </span>
            </label>
          ))}

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}>
            <input type="checkbox" checked={noindex} onChange={(e) => setNoindex(e.target.checked)} />
            <span>اقفل الصفحة عن جوجل (متظهرش في نتايج البحث)</span>
          </label>

          <h4 style={{ marginBottom: 4 }}>شكلها في جوجل</h4>
          <div style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12, maxWidth: 620, background: '#fff' }}>
            <div style={{ color: '#1a0dab', fontSize: 18, lineHeight: 1.4, overflowWrap: 'anywhere' }}>{preview.title}</div>
            <div style={{ color: '#006621', fontSize: 12, direction: 'ltr', textAlign: 'start' }}>
              {host}
              {editing.path}
            </div>
            <div style={{ color: '#4d5156', fontSize: 13, lineHeight: 1.6 }}>
              {preview.description.length > 160 ? `${preview.description.slice(0, 157)}...` : preview.description}
            </div>
          </div>
          <p style={{ fontSize: 12, color: '#666' }}>
            {preview.title.length > 60 && 'العنوان أطول من ٦٠ حرف، جوجل ممكن يقطعه. '}
            {preview.description.length > 160 && 'الوصف أطول من ١٦٠ حرف، جوجل ممكن يقطعه. '}
            {!preview.isIndexable && 'الصفحة دلوقتي مش هتظهر في نتايج البحث.'}
          </p>

          <h4 style={{ marginBottom: 4 }}>النص الكامل اللي الزائر هيقراه</h4>
          <div style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12 }}>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{preview.heading}</div>
            <p style={{ lineHeight: 1.9, marginTop: 6 }}>{preview.intro}</p>
          </div>

          {error && <p style={{ color: '#b00' }}>{error}</p>}
          <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
            <button type="button" className="admin-submit" disabled={busy} onClick={() => void save()}>
              {busy ? 'بيتحفظ...' : 'احفظ'}
            </button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => void reset()}>
              رجوع لكلام الموقع
            </button>
          </div>
        </div>
      )}
    </>
  );
}
