'use client';

import { useCallback, useEffect, useState } from 'react';
import { DeleteBtn, EditBtn, errOf } from '../shared';
import { api } from '../shared';
import type { Json, HomeBlockHighlight, HomeBlockTestimonial } from '../types';

/**
 * The managed area above the categories, in the panel: «الأفضل» and what customers said.
 *
 * «الأفضل» is free-form on purpose — «أفضل منتج»، «أفضل خدمة»، «أفضل عيادة»، or any words he types — with a line under
 * it, an image or a link, its place in the list and whether it shows. The comments are his to add from what customers
 * actually said; the platform never publishes one nobody confirmed. Both lists reorder in one save, so a patient never
 * sees a half-moved list.
 */
export function HomeBlocksTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [highlights, setHighlights] = useState<HomeBlockHighlight[]>([]);
  const [testimonials, setTestimonials] = useState<HomeBlockTestimonial[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [paid, setPaid] = useState('');
  const [name, setName] = useState('');
  const [quote, setQuote] = useState('');

  const load = useCallback(async () => {
    const r = await api('/manage/home-blocks');
    if (!r.ok) return;
    const data = r.data as { highlights: HomeBlockHighlight[]; testimonials: HomeBlockTestimonial[] };
    setHighlights(data.highlights);
    setTestimonials(data.testimonials);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const move = async (list: 'highlights' | 'testimonials', index: number, by: -1 | 1) => {
    const rows = list === 'highlights' ? [...highlights] : [...testimonials];
    const to = index + by;
    if (to < 0 || to >= rows.length) return;
    [rows[index], rows[to]] = [rows[to], rows[index]];
    if (list === 'highlights') setHighlights(rows as HomeBlockHighlight[]);
    else setTestimonials(rows as HomeBlockTestimonial[]);
    const r = await api('/manage/home-blocks/reorder', 'POST', { list, ids: rows.map((row) => row.id) });
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    void load();
  };

  const toggle = async (list: 'highlights' | 'testimonials', row: HomeBlockHighlight | HomeBlockTestimonial) => {
    const base =
      list === 'highlights'
        ? {
            titleAr: (row as HomeBlockHighlight).titleAr,
            bodyAr: (row as HomeBlockHighlight).bodyAr,
            imageUrl: (row as HomeBlockHighlight).imageUrl,
            linkUrl: (row as HomeBlockHighlight).linkUrl,
            paidLabelAr: (row as HomeBlockHighlight).paidLabelAr,
          }
        : {
            nameAr: (row as HomeBlockTestimonial).nameAr,
            quoteAr: (row as HomeBlockTestimonial).quoteAr,
            sourceAr: (row as HomeBlockTestimonial).sourceAr,
            rating: (row as HomeBlockTestimonial).rating,
          };
    const r = await api(`/manage/home-blocks/${list}/${row.id}`, 'PATCH', { ...base, isActive: !row.isActive });
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    setMsg(row.isActive ? 'اتخفي من الصفحة.' : 'رجع يظهر.');
    void load();
  };

  return (
    <>
      <h2>إضافة «الأفضل»</h2>
      <div className="manage-panel" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <input
          aria-label="عنوان الأفضل"
          placeholder="أفضل منتج، أفضل عيادة، أو أي عنوان"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          style={{ padding: 8, minWidth: 220 }}
        />
        <input
          aria-label="سطر تحت العنوان"
          placeholder="سطر قصير تحته"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          style={{ padding: 8, minWidth: 220 }}
        />
        <input
          aria-label="رابط"
          placeholder="رابط داخلي أو https"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          style={{ padding: 8 }}
        />
        <select aria-label="مدفوع" value={paid} onChange={(e) => setPaid(e.target.value)} style={{ padding: 8 }}>
          <option value="">مش مدفوع</option>
          <option value="مميز">مميز</option>
          <option value="إعلان">إعلان</option>
        </select>
        <button
          type="button"
          onClick={async () => {
            const r = await api('/manage/home-blocks/highlights', 'POST', {
              titleAr: title,
              bodyAr: body || undefined,
              linkUrl: link || undefined,
              paidLabelAr: paid || undefined,
            });
            if (!r.ok) {
              setMsg(errOf(r.data as Json));
              return;
            }
            setMsg('اتضاف.');
            setTitle('');
            setBody('');
            setLink('');
            setPaid('');
            void load();
          }}
        >
          إضافة
        </button>
      </div>
      <div className="results-list">
        {highlights.map((h, index) => (
          <article className="result-card" key={h.id} style={h.isActive ? undefined : { opacity: 0.55 }}>
            <h2>
              {h.titleAr} {h.paidLabelAr && <span className="result-type">{h.paidLabelAr}</span>}
            </h2>
            {h.bodyAr && <p>{h.bodyAr}</p>}
            <div className="result-meta">
              <span style={{ display: 'inline-flex', gap: 4 }}>
                <button type="button" aria-label={`رفع ${h.titleAr}`} disabled={index === 0} onClick={() => move('highlights', index, -1)}>
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`تنزيل ${h.titleAr}`}
                  disabled={index === highlights.length - 1}
                  onClick={() => move('highlights', index, 1)}
                >
                  ↓
                </button>
              </span>
              <button type="button" onClick={() => toggle('highlights', h)}>
                {h.isActive ? 'إخفاء' : 'إظهار'}
              </button>
              <EditBtn
                fields={[
                  { key: 'titleAr', label: 'العنوان', value: h.titleAr },
                  { key: 'bodyAr', label: 'السطر', value: h.bodyAr },
                  { key: 'linkUrl', label: 'الرابط', value: h.linkUrl },
                  {
                    key: 'paidLabelAr',
                    label: 'مدفوع',
                    value: h.paidLabelAr,
                    type: 'select',
                    options: [
                      ['', 'مش مدفوع'],
                      ['مميز', 'مميز'],
                      ['إعلان', 'إعلان'],
                    ],
                  },
                ]}
                onSave={async (c) => {
                  const r = await api(`/manage/home-blocks/highlights/${h.id}`, 'PATCH', { titleAr: h.titleAr, ...c });
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتحفظ.');
                  void load();
                  return '';
                }}
              />
              <DeleteBtn
                name={h.titleAr}
                onDelete={async (reason) => {
                  const r = await api(`/manage/home-blocks/highlights/${h.id}`, 'DELETE', { reason, confirmName: h.titleAr });
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتحذف.');
                  void load();
                  return '';
                }}
              />
            </div>
          </article>
        ))}
      </div>

      <h2>إضافة كلمة من عميل</h2>
      <div className="manage-panel" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <input aria-label="اسم العميل" placeholder="الاسم" value={name} onChange={(e) => setName(e.target.value)} style={{ padding: 8 }} />
        <input
          aria-label="كلمة العميل"
          placeholder="الكلمة زي ما قالها"
          value={quote}
          onChange={(e) => setQuote(e.target.value)}
          style={{ padding: 8, minWidth: 260 }}
        />
        <button
          type="button"
          onClick={async () => {
            const r = await api('/manage/home-blocks/testimonials', 'POST', { nameAr: name, quoteAr: quote });
            if (!r.ok) {
              setMsg(errOf(r.data as Json));
              return;
            }
            setMsg('اتضافت.');
            setName('');
            setQuote('');
            void load();
          }}
        >
          إضافة
        </button>
      </div>
      <div className="results-list">
        {testimonials.map((t, index) => (
          <article className="result-card" key={t.id} style={t.isActive ? undefined : { opacity: 0.55 }}>
            <h2>
              {t.nameAr} <span className="result-type">{t.rating ? `${t.rating} من ٥` : 'بدون تقييم'}</span>
            </h2>
            <p>{t.quoteAr}</p>
            <div className="result-meta">
              <span style={{ display: 'inline-flex', gap: 4 }}>
                <button type="button" aria-label={`رفع ${t.nameAr}`} disabled={index === 0} onClick={() => move('testimonials', index, -1)}>
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`تنزيل ${t.nameAr}`}
                  disabled={index === testimonials.length - 1}
                  onClick={() => move('testimonials', index, 1)}
                >
                  ↓
                </button>
              </span>
              <button type="button" onClick={() => toggle('testimonials', t)}>
                {t.isActive ? 'إخفاء' : 'إظهار'}
              </button>
              <DeleteBtn
                name={t.nameAr}
                onDelete={async (reason) => {
                  const r = await api(`/manage/home-blocks/testimonials/${t.id}`, 'DELETE', { reason, confirmName: t.nameAr });
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتحذفت.');
                  void load();
                  return '';
                }}
              />
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
