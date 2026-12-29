'use client';

import { useCallback, useEffect, useState } from 'react';
import { ORG_TYPES, ORG_STATUS } from '../labels';
import { api } from '../shared';
import type { Org } from '../types';
import FacilityPagePanel from '../../../_components/FacilityPagePanel';
import { PlaceName } from '../../../_lib/place-name';

export function PagesTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [open, setOpen] = useState('');
  const [q, setQ] = useState('');
  const load = useCallback(async () => {
    const r = await api('/manage/organizations');
    if (r.ok) setOrgs(r.data as Org[]);
    else setMsg('مقدرناش نحمّل المنشآت.');
  }, [setMsg]);
  useEffect(() => {
    void load();
  }, [load]);
  const adminCall = useCallback((path: string, method?: string, body?: unknown) => api(`/manage${path}`, method, body), []);
  const term = q.trim();
  const shown = term ? orgs.filter((o) => o.name.includes(term) || o.branches.some((b) => b.name.includes(term))) : orgs;
  return (
    <>
      <h2>صفحات المنشآت</h2>
      <p className="hint">
        الصفحة اللي المرضى بيشوفوها لكل فرع: الصور، المنتجات أو الأقسام والأسعار، والعروض. تقدر تعدّل أي حاجة هنا حتى لو المنشأة ما عدّلتهاش
        بنفسها.
      </p>
      <input
        aria-label="ابحث عن منشأة"
        placeholder="ابحث باسم المنشأة أو الفرع"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        style={{ padding: 8, marginBottom: 8 }}
      />
      {shown.length ? (
        <div className="results-list">
          {shown.map((o) => (
            <article className="result-card" key={o.id}>
              <h2>
                {o.name}{' '}
                <span className="result-type">
                  {ORG_TYPES[o.type] ?? o.type} · {ORG_STATUS[o.verificationStatus] ?? o.verificationStatus}
                </span>
              </h2>
              {o.branches.length ? (
                o.branches.map((b) => (
                  <div key={b.id} style={{ borderTop: '1px solid #e3e9ec', paddingTop: 8, marginTop: 8 }}>
                    <p>
                      <strong>{b.name}</strong> · {b.village.nameAr} · {b.isActive ? 'مفعّل' : 'غير مفعّل'}
                    </p>
                    <div className="result-meta">
                      <button type="button" onClick={() => setOpen(open === b.id ? '' : b.id)}>
                        {open === b.id ? 'إغلاق' : 'الصور والمنتجات والعروض'}
                      </button>
                      <a href={`/clinic/${b.id}`} target="_blank" rel="noopener noreferrer">
                        افتح الصفحة
                      </a>
                    </div>
                    {open === b.id && (
                      <FacilityPagePanel
                        call={adminCall}
                        branchId={b.id}
                        organizationId={o.id}
                        admin
                        lab={o.type === 'LABORATORY'}
                        title={o.type === 'LABORATORY' ? `تحاليل وأسعار ${b.name}` : `صفحة ${b.name}`}
                      />
                    )}
                  </div>
                ))
              ) : (
                <p className="hint">المنشأة ملهاش فروع لسه، فمفيش صفحة تظهر للمرضى.</p>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <p>مفيش منشآت مطابقة.</p>
        </div>
      )}
    </>
  );
}
