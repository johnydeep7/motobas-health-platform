'use client';

import { useCallback, useEffect, useState } from 'react';
import { CATEGORIES } from '../labels';
import { DeleteBtn, EditBtn, errOf } from '../shared';
import { api } from '../shared';
import type { Json, MedSvc } from '../types';

export function ServicesTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<MedSvc[]>([]);
  const [f, setF] = useState({ nameAr: '', nameEn: '', category: 'CONSULTATION', description: '' });
  const load = useCallback(async () => {
    const r = await api('/manage/medical-services');
    if (r.ok) setItems(r.data as MedSvc[]);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <>
      <h2>إضافة خدمة للكتالوج</h2>
      <div className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <input
          aria-label="اسم الخدمة بالعربي"
          placeholder="اسم الخدمة بالعربي"
          value={f.nameAr}
          onChange={(e) => setF({ ...f, nameAr: e.target.value })}
          style={{ padding: 8 }}
        />
        <input
          aria-label="الاسم بالإنجليزي"
          placeholder="الاسم بالإنجليزي (اختياري)"
          value={f.nameEn}
          onChange={(e) => setF({ ...f, nameEn: e.target.value })}
          style={{ padding: 8 }}
        />
        <select aria-label="الفئة" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
          {Object.entries(CATEGORIES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <input
          aria-label="الوصف"
          placeholder="الوصف (اختياري)"
          value={f.description}
          onChange={(e) => setF({ ...f, description: e.target.value })}
          style={{ padding: 8 }}
        />
        <button
          type="button"
          className="admin-submit"
          onClick={async () => {
            const r = await api('/manage/medical-services', 'POST', {
              nameAr: f.nameAr,
              nameEn: f.nameEn || undefined,
              category: f.category,
              description: f.description || undefined,
            });
            if (!r.ok) {
              setMsg(errOf(r.data as Json));
              return;
            }
            setMsg('اتضافت الخدمة.');
            setF({ nameAr: '', nameEn: '', category: 'CONSULTATION', description: '' });
            void load();
          }}
        >
          إضافة
        </button>
      </div>
      <h2>الخدمات ({items.length})</h2>
      <div className="results-list">
        {items.map((s) => (
          <article className="result-card" key={s.id}>
            <h2>
              {s.nameAr}{' '}
              <span className="result-type">
                {CATEGORIES[s.category] ?? s.category} · {s.isActive ? 'مفعّلة' : 'موقوفة'} · معروضة في {s._count.offerings} فرع
              </span>
            </h2>
            <div className="result-meta">
              <button
                type="button"
                onClick={async () => {
                  const r = await api(`/manage/medical-services/${s.id}`, 'PATCH', { isActive: !s.isActive });
                  if (!r.ok) {
                    setMsg(errOf(r.data as Json));
                    return;
                  }
                  void load();
                }}
              >
                {s.isActive ? 'إيقاف' : 'تفعيل'}
              </button>
              <EditBtn
                fields={[
                  { key: 'nameAr', label: 'الاسم', value: s.nameAr },
                  { key: 'nameEn', label: 'الاسم بالإنجليزي', value: s.nameEn },
                  { key: 'description', label: 'الوصف', value: s.description },
                  { key: 'category', label: 'النوع', value: s.category, type: 'select', options: Object.entries(CATEGORIES) },
                ]}
                clearable={['nameEn', 'description']}
                onSave={async (c, reason) => {
                  // The Arabic name is required, so it is not clearable. The English name and the description can be
                  // emptied: an emptied box goes as null, and the service stores «no value» instead of an empty string.
                  const body = {
                    ...c,
                    ...(c.nameEn === '' ? { nameEn: null } : {}),
                    ...(c.description === '' ? { description: null } : {}),
                  };
                  const r = await api(`/manage/medical-services/${s.id}`, 'PATCH', body);
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتحفظ التعديل.');
                  void load();
                  return '';
                }}
              />{' '}
              <DeleteBtn
                name={s.nameAr}
                onDelete={async (reason) => {
                  const r = await api(`/manage/medical-services/${s.id}`, 'DELETE', { reason, confirmName: s.nameAr });
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتحذفت الخدمة.');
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
