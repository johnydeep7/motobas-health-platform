'use client';

import { useCallback, useEffect, useState } from 'react';
import { DeleteBtn, EditBtn, errOf } from '../shared';
import { api } from '../shared';
import type { Json, Specialty } from '../types';

/**
 * The sections of the town's medical ground, and everything the owner can do to them without touching code.
 *
 * The list is what every surface offers a patient — the home grid, the directory index, the app — so it is the same
 * list in one place: add a section, rename it, give it the words the places already use (aliases), say whether it is a
 * speciality or a kind of place, hide it, bring it back, move it up or down, or delete it. Order is the order a patient
 * reads, and it is saved as one list, so the page never shows a half-reordered index.
 */
export function SpecialtiesTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<Specialty[]>([]);
  const [name, setName] = useState('');
  const [aliases, setAliases] = useState('');
  const [kind, setKind] = useState('SPECIALITY');
  const load = useCallback(async () => {
    const r = await api('/manage/specialties');
    if (r.ok) setItems(r.data as Specialty[]);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const save = (ids: string[]) =>
    api('/manage/specialties/reorder', 'POST', { ids }).then((r) => {
      if (!r.ok) {
        setMsg(errOf(r.data as Json));
        return;
      }
      void load();
    });

  /** One step up or down: the whole list is sent in its new order, so the panel and the site agree at once. */
  const move = (index: number, by: -1 | 1) => {
    const next = [...items];
    const to = index + by;
    if (to < 0 || to >= next.length) return;
    [next[index], next[to]] = [next[to], next[index]];
    setItems(next);
    void save(next.map((s) => s.id));
  };

  return (
    <>
      <h2>إضافة قسم</h2>
      <div className="manage-panel" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <input
          aria-label="اسم القسم"
          placeholder="اسم القسم، مثال: علاج طبيعي"
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{ padding: 8 }}
        />
        <input
          aria-label="أسماء بديلة"
          placeholder="الكلمات اللي الأماكن بتكتبها، مفصولة بفاصلة"
          value={aliases}
          onChange={(e) => setAliases(e.target.value)}
          style={{ padding: 8, minWidth: 260 }}
        />
        <select aria-label="نوع القسم" value={kind} onChange={(e) => setKind(e.target.value)} style={{ padding: 8 }}>
          <option value="SPECIALITY">تخصص</option>
          <option value="PLACE_TYPE">نوع مكان</option>
        </select>
        <button
          type="button"
          className="admin-submit"
          onClick={async () => {
            const body = { nameAr: name, kind, aliases: [name, ...aliases.split(/[,،]/)].map((a) => a.trim()).filter(Boolean) };
            const r = await api('/manage/specialties', 'POST', body);
            if (!r.ok) {
              setMsg(errOf(r.data as Json));
              return;
            }
            setMsg('اتضاف القسم.');
            setName('');
            setAliases('');
            void load();
          }}
        >
          إضافة
        </button>
      </div>
      <p style={{ fontSize: 13, color: '#4a5b68' }}>
        القسم بيظهر في الرئيسية وفي الدليل وفي التطبيق من نفس القائمة. الأسماء البديلة هي اللي بتربط أماكن موجودة بالقسم من غير ما حد يعدّل
        تخصصها.
      </p>
      <div className="results-list">
        {items.map((s, index) => (
          <article className="result-card" key={s.id} style={s.isActive ? undefined : { opacity: 0.55 }}>
            <h2>
              {s.nameAr}{' '}
              <span className="result-type">
                {s.kind === 'PLACE_TYPE' ? 'نوع مكان' : 'تخصص'}
                {s.isActive ? '' : ' · مخفي'}
              </span>
              <span className="result-type">{s._count.doctors} طبيب</span>
            </h2>
            {s.aliases.length > 0 && <p style={{ fontSize: 12, color: '#4a5b68' }}>أسماء بديلة: {s.aliases.join('، ')}</p>}
            <div className="result-meta">
              <span style={{ display: 'inline-flex', gap: 4 }}>
                <button type="button" aria-label={`رفع ${s.nameAr}`} disabled={index === 0} onClick={() => move(index, -1)}>
                  ↑
                </button>
                <button type="button" aria-label={`تنزيل ${s.nameAr}`} disabled={index === items.length - 1} onClick={() => move(index, 1)}>
                  ↓
                </button>
              </span>
              <button
                type="button"
                onClick={async () => {
                  const r = await api(`/manage/specialties/${s.id}`, 'PATCH', { nameAr: s.nameAr, isActive: !s.isActive });
                  if (!r.ok) {
                    setMsg(errOf(r.data as Json));
                    return;
                  }
                  setMsg(s.isActive ? 'اتخفي القسم من كل الصفحات.' : 'رجع القسم يظهر.');
                  void load();
                }}
              >
                {s.isActive ? 'إخفاء' : 'إظهار'}
              </button>
              <EditBtn
                fields={[
                  { key: 'nameAr', label: 'الاسم', value: s.nameAr },
                  { key: 'nameEn', label: 'الاسم بالإنجليزي', value: s.nameEn },
                  { key: 'aliases', label: 'أسماء بديلة (بفاصلة)', value: s.aliases.join('، ') },
                  {
                    key: 'kind',
                    label: 'النوع',
                    value: s.kind,
                    type: 'select',
                    options: [
                      ['SPECIALITY', 'تخصص'],
                      ['PLACE_TYPE', 'نوع مكان'],
                    ],
                  },
                ]}
                clearable={['nameEn']}
                onSave={async (c) => {
                  const body: Record<string, unknown> = { nameAr: s.nameAr, nameEn: s.nameEn, kind: s.kind, ...c };
                  // The Arabic name is required; the English one can be emptied, and an emptied box goes as null so the
                  // section shows one name instead of an empty line.
                  if (c.nameEn === '') body.nameEn = null;
                  if (typeof c.aliases === 'string')
                    body.aliases = c.aliases
                      .split(/[,،]/)
                      .map((a) => a.trim())
                      .filter(Boolean);
                  const r = await api(`/manage/specialties/${s.id}`, 'PATCH', body);
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتحفظ التعديل.');
                  void load();
                  return '';
                }}
              />
              <DeleteBtn
                name={s.nameAr}
                onDelete={async (reason) => {
                  const r = await api(`/manage/specialties/${s.id}`, 'DELETE', { reason, confirmName: s.nameAr });
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتحذف القسم.');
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
