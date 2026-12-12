'use client';

import { useCallback, useEffect, useState } from 'react';
import { DeleteBtn, EditBtn, errOf } from '../shared';
import { api } from '../shared';
import type { Json, Specialty } from '../types';

export function SpecialtiesTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<Specialty[]>([]); const [name, setName] = useState('');
  const load = useCallback(async () => { const r = await api('/manage/specialties'); if (r.ok) setItems(r.data as Specialty[]); }, []);
  useEffect(() => { void load(); }, [load]);
  return <>
    <h2>إضافة تخصص</h2>
    <div className="manage-panel" style={{ display: 'flex', gap: 6 }}>
      <input aria-label="اسم التخصص" placeholder="اسم التخصص" value={name} onChange={(e) => setName(e.target.value)} style={{ padding: 8 }} />
      <button type="button" onClick={async () => { const r = await api('/manage/specialties', 'POST', { nameAr: name }); if (!r.ok) { setMsg(errOf(r.data as Json)); return; } setMsg('اتضاف التخصص.'); setName(''); void load(); }}>إضافة</button>
    </div>
    <div className="results-list">{items.map((s) => <article className="result-card" key={s.id}>
      <h2>{s.nameAr} <span className="result-type">{s._count.doctors} طبيب</span></h2>
      <div className="result-meta"><EditBtn fields={[{ key: 'nameAr', label: 'الاسم', value: s.nameAr }, { key: 'nameEn', label: 'الاسم بالإنجليزي', value: s.nameEn }]} onSave={async (c) => { const r = await api(`/manage/specialties/${s.id}`, 'PATCH', { nameAr: s.nameAr, ...c }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحفظ التعديل.'); void load(); return ''; }} /> <DeleteBtn name={s.nameAr} onDelete={async (reason) => { const r = await api(`/manage/specialties/${s.id}`, 'DELETE', { reason, confirmName: s.nameAr }); if (!r.ok) return errOf(r.data as Json); setMsg('اتحذف التخصص.'); void load(); return ''; }} /></div>
    </article>)}</div>
  </>;
}
