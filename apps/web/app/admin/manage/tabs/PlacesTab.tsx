'use client';

import { useCallback, useEffect, useState } from 'react';
import { DeleteBtn, EditBtn, errOf } from '../shared';
import { api } from '../shared';
import type { Json, Gov } from '../types';

export function PlacesTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [places, setPlaces] = useState<Gov[]>([]);
  const [df, setDf] = useState({ governorateId: '', nameAr: '' });
  const [vf, setVf] = useState({ districtId: '', nameAr: '' });
  const load = useCallback(async () => {
    const r = await api('/manage/places');
    if (r.ok) setPlaces(r.data as Gov[]);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <>
      <h2>إضافة مركز</h2>
      <div className="manage-panel admin-row">
        <select aria-label="المحافظة" value={df.governorateId} onChange={(e) => setDf({ ...df, governorateId: e.target.value })}>
          <option value="">اختار المحافظة</option>
          {places.map((g) => (
            <option key={g.id} value={g.id}>
              {g.nameAr}
            </option>
          ))}
        </select>
        <input
          aria-label="اسم المركز"
          placeholder="اسم المركز"
          value={df.nameAr}
          onChange={(e) => setDf({ ...df, nameAr: e.target.value })}
        />
        <button
          type="button"
          className="admin-submit"
          onClick={async () => {
            const r = await api('/manage/districts', 'POST', df);
            if (!r.ok) {
              setMsg(errOf(r.data as Json));
              return;
            }
            setMsg('اتضاف المركز.');
            setDf({ governorateId: '', nameAr: '' });
            void load();
          }}
        >
          إضافة
        </button>
      </div>
      <h2>إضافة قرية</h2>
      <div className="manage-panel admin-row">
        <select aria-label="المركز" value={vf.districtId} onChange={(e) => setVf({ ...vf, districtId: e.target.value })}>
          <option value="">اختار المركز</option>
          {places.flatMap((g) =>
            g.districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nameAr} ({g.nameAr})
              </option>
            )),
          )}
        </select>
        <input
          aria-label="اسم القرية"
          placeholder="اسم القرية"
          value={vf.nameAr}
          onChange={(e) => setVf({ ...vf, nameAr: e.target.value })}
        />
        <button
          type="button"
          className="admin-submit"
          onClick={async () => {
            const r = await api('/manage/villages', 'POST', vf);
            if (!r.ok) {
              setMsg(errOf(r.data as Json));
              return;
            }
            setMsg('اتضافت القرية.');
            setVf({ districtId: '', nameAr: '' });
            void load();
          }}
        >
          إضافة
        </button>
      </div>
      <div className="results-list">
        {places.map((g) =>
          g.districts.map((d) => (
            <article className="result-card" key={d.id}>
              <h2>
                {d.nameAr} <span className="result-type">{g.nameAr}</span>{' '}
                <EditBtn
                  small
                  fields={[{ key: 'nameAr', label: 'اسم المركز', value: d.nameAr }]}
                  onSave={async (c) => {
                    const r = await api(`/manage/districts/${d.id}`, 'PATCH', c);
                    if (!r.ok) return errOf(r.data as Json);
                    setMsg('اتحفظ التعديل.');
                    void load();
                    return '';
                  }}
                />
              </h2>
              {d.villages.map((v) => (
                <p key={v.id}>
                  · {v.nameAr} {v._count?.branches ? `(${v._count.branches} فرع)` : <span className="report-none">مفيش فروع</span>}{' '}
                  <EditBtn
                    small
                    fields={[{ key: 'nameAr', label: 'اسم القرية', value: v.nameAr }]}
                    onSave={async (c, reason) => {
                      const r = await api(`/manage/villages/${v.id}`, 'PATCH', c);
                      if (!r.ok) return errOf(r.data as Json);
                      setMsg('اتحفظ التعديل.');
                      void load();
                      return '';
                    }}
                  />{' '}
                  <DeleteBtn
                    small
                    name={v.nameAr}
                    onDelete={async (reason) => {
                      const r = await api(`/manage/villages/${v.id}`, 'DELETE', { reason, confirmName: v.nameAr });
                      if (!r.ok) return errOf(r.data as Json);
                      setMsg('اتحذفت القرية.');
                      void load();
                      return '';
                    }}
                  />
                </p>
              ))}
            </article>
          )),
        )}
      </div>
    </>
  );
}
