'use client';

import { useCallback, useEffect, useState } from 'react';
import { DeleteBtn, EditBtn, api, errOf } from '../shared';
import type { Json } from '../types';

/**
 * «وسم التشخيص»: the short list of Arabic labels a doctor picks from beside his note on a visit.
 *
 * The list is his, in one place: add a tag, rename it, move it up or down, hide it from new visits, bring it back, or
 * delete it. Hiding is what a tag he no longer wants should get, because the visits already carrying it keep counting;
 * deleting detaches it from those visits (the notes themselves are never touched) and the panel says how many visits
 * that was, so nothing about a patient changes quietly.
 */
type Tag = {
  id: string;
  nameAr: string;
  sortOrder: number;
  isActive: boolean;
  _count: { visitNotes: number };
};

export function DiagnosisTagsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<Tag[]>([]);
  const [name, setName] = useState('');

  const load = useCallback(async () => {
    const r = await api('/manage/diagnosis-tags');
    if (r.ok) setItems(r.data as Tag[]);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const save = (ids: string[]) =>
    api('/manage/diagnosis-tags/reorder', 'POST', { ids }).then((r) => {
      if (!r.ok) {
        setMsg(errOf(r.data as Json));
        return;
      }
      void load();
    });

  /** One step up or down: the whole list goes in its new order, so the doctor's screen never sees half a reorder. */
  const move = (index: number, by: -1 | 1) => {
    const next = [...items];
    const to = index + by;
    if (to < 0 || to >= next.length) return;
    [next[index], next[to]] = [next[to], next[index]];
    setItems(next);
    void save(next.map((t) => t.id));
  };

  return (
    <>
      <h2>إضافة وسم تشخيص</h2>
      <div className="manage-panel" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <input
          aria-label="اسم الوسم"
          placeholder="اسم الوسم، مثال: التهاب حلق"
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{ padding: 8 }}
        />
        <button
          type="button"
          className="admin-submit"
          onClick={async () => {
            const r = await api('/manage/diagnosis-tags', 'POST', { nameAr: name });
            if (!r.ok) {
              setMsg(errOf(r.data as Json));
              return;
            }
            setMsg('اتضاف الوسم.');
            setName('');
            void load();
          }}
        >
          إضافة
        </button>
      </div>
      <p style={{ fontSize: 13, color: '#4a5b68' }}>
        الوسوم هي اللي الدكتور بيختار منها جنب ملاحظة الزيارة، والتقارير بتعدّ بيها الحالات المتشابهة. الوسم المخفي مش بيظهر للدكتور في زيارة
        جديدة، والزيارات اللي شايلاه بتفضل محسوبة عليه.
      </p>
      <div className="results-list">
        {items.map((t, index) => (
          <article className="result-card" key={t.id} style={t.isActive ? undefined : { opacity: 0.55 }}>
            <h2>
              {t.nameAr} {t.isActive ? '' : <span className="result-type">مخفي</span>}
              <span className="result-type">{t._count.visitNotes} زيارة</span>
            </h2>
            <div className="result-meta">
              <span style={{ display: 'inline-flex', gap: 4 }}>
                <button type="button" aria-label={`رفع ${t.nameAr}`} disabled={index === 0} onClick={() => move(index, -1)}>
                  ↑
                </button>
                <button type="button" aria-label={`تنزيل ${t.nameAr}`} disabled={index === items.length - 1} onClick={() => move(index, 1)}>
                  ↓
                </button>
              </span>
              <button
                type="button"
                onClick={async () => {
                  const r = await api(`/manage/diagnosis-tags/${t.id}`, 'PATCH', { nameAr: t.nameAr, isActive: !t.isActive });
                  if (!r.ok) {
                    setMsg(errOf(r.data as Json));
                    return;
                  }
                  setMsg(t.isActive ? 'اتخفي الوسم من الزيارات الجديدة.' : 'رجع الوسم يظهر.');
                  void load();
                }}
              >
                {t.isActive ? 'إخفاء' : 'إظهار'}
              </button>
              <EditBtn
                fields={[{ key: 'nameAr', label: 'الاسم', value: t.nameAr }]}
                onSave={async (c) => {
                  const r = await api(`/manage/diagnosis-tags/${t.id}`, 'PATCH', { nameAr: String(c.nameAr ?? t.nameAr) });
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتحفظ الاسم، والزيارات اللي شايلاه هتظهر بالاسم الجديد.');
                  void load();
                  return '';
                }}
              />
              <DeleteBtn
                name={t.nameAr}
                onDelete={async (reason) => {
                  const r = await api(`/manage/diagnosis-tags/${t.id}`, 'DELETE', { reason, confirmName: t.nameAr });
                  if (!r.ok) return errOf(r.data as Json);
                  const detached = (r.data as { detachedVisits?: number }).detachedVisits ?? 0;
                  setMsg(detached ? `اتحذف الوسم، واتفصل عن ${detached} زيارة. الملاحظات نفسها زي ما هي.` : 'اتحذف الوسم.');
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
