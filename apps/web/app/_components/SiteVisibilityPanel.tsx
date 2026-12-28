'use client';

import { useCallback, useMemo, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';

/**
 * «الظهور»: one screen where he decides what the public site shows.
 *
 * Four lists, each with the switch that already governs it, so nothing is a second truth: a place's online switch, a
 * doctor's public page, a specialty and a service. Turning one off takes it off the public pages on the next visit and
 * keeps the record, so turning it back on restores it exactly as it was — nothing is deleted by hiding it.
 *
 * The search box is shared: on a phone the useful question is "where is this doctor", not "which list is he in".
 */
type Kind = 'places' | 'doctors' | 'specialties' | 'services';
type Row = { id: string; name: string; note: string; on: boolean; toggleable: boolean; why?: string };
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

type Listing = { id: string; nameAr: string; kind: string; isPublished?: boolean; villageNameAr?: string };
type Doctor = {
  id: string;
  fullName: string;
  verification: string;
  publicProfileEnabled?: boolean;
  specialties?: { specialty: { nameAr: string } }[];
};
type Specialty = { id: string; nameAr: string; isActive: boolean };
type MedSvc = { id: string; nameAr: string; isActive: boolean };

const TITLES: Record<Kind, string> = { places: 'الأماكن', doctors: 'الأطباء', specialties: 'التخصصات', services: 'الخدمات' };

export default function SiteVisibilityPanel({ call }: { call: Call }) {
  const [rows, setRows] = useState<Record<Kind, Row[]>>({ places: [], doctors: [], specialties: [], services: [] });
  const [busy, setBusy] = useState(true);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [openKind, setOpenKind] = useState<Kind | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setErr('');
      const [l, d, s, v] = await Promise.all([
        call('/manage/directory-listings', 'GET', undefined, signal),
        call('/manage/doctors', 'GET', undefined, signal),
        call('/manage/specialties', 'GET', undefined, signal),
        call('/manage/medical-services', 'GET', undefined, signal),
      ]);
      if (signal?.aborted) return;
      setBusy(false);
      if (!l.ok || !d.ok || !s.ok || !v.ok) {
        setErr('مقدرتش أجيب القوايم. جرّب تحديث الصفحة.');
        return;
      }
      // The places endpoint answers { items }, the other three answer an array: read both rather than guess.
      const raw = l.data as { items?: Listing[]; listings?: Listing[] } | Listing[];
      const listings = Array.isArray(raw) ? raw : (raw.items ?? raw.listings ?? []);
      setRows({
        places: (Array.isArray(listings) ? listings : []).map((row) => ({
          id: row.id,
          name: row.nameAr,
          note: row.villageNameAr ?? '',
          on: row.isPublished !== false,
          toggleable: true,
        })),
        doctors: (d.data as Doctor[]).map((row) => ({
          id: row.id,
          name: row.fullName,
          note: row.specialties?.map((x) => x.specialty.nameAr).join('، ') ?? '',
          on: row.publicProfileEnabled === true,
          toggleable: row.verification === 'VERIFIED',
          why: row.verification === 'VERIFIED' ? undefined : 'لازم يتوثق الأول',
        })),
        specialties: (s.data as Specialty[]).map((row) => ({ id: row.id, name: row.nameAr, note: '', on: row.isActive, toggleable: true })),
        services: (v.data as MedSvc[]).map((row) => ({ id: row.id, name: row.nameAr, note: '', on: row.isActive, toggleable: true })),
      });
    },
    [call],
  );

  useCancelledRead(load);

  const toggle = async (kind: Kind, row: Row) => {
    setMsg('');
    setErr('');
    const next = !row.on;
    const r =
      kind === 'places'
        ? await call(`/manage/directory-listings/${row.id}/visibility`, 'POST', { active: next })
        : kind === 'doctors'
          ? await call(`/manage/doctors/${row.id}/visibility`, 'POST', { published: next })
          : kind === 'specialties'
            ? // The specialty endpoint takes the whole row: the name it already has goes back with the switch.
              await call(`/manage/specialties/${row.id}`, 'PATCH', { nameAr: row.name, isActive: next })
            : await call(`/manage/medical-services/${row.id}`, 'PATCH', { isActive: next });
    if (!r.ok) {
      const detail = (r.data as { message?: string | string[] })?.message;
      setErr(Array.isArray(detail) ? detail[0] : detail || 'مش عارف أغيّر الحالة. جرّب تاني.');
      return;
    }
    setRows((all) => ({ ...all, [kind]: all[kind].map((item) => (item.id === row.id ? { ...item, on: next } : item)) }));
    setMsg(next ? `«${row.name}» بقى ظاهر.` : `«${row.name}» اتخفى من الموقع.`);
  };

  const filtered = useMemo(() => {
    const needle = q.trim();
    const pick = (list: Row[]) => (needle ? list.filter((row) => row.name.includes(needle)) : list);
    return {
      places: pick(rows.places),
      doctors: pick(rows.doctors),
      specialties: pick(rows.specialties),
      services: pick(rows.services),
    } as Record<Kind, Row[]>;
  }, [q, rows]);

  const hidden = (kind: Kind) => rows[kind].filter((row) => !row.on).length;

  return (
    <div>
      <div className="section-heading">
        <h2>الظهور</h2>
        <span>اللي بيتشال من هنا بيتخفي من الموقع ومش بيتمسح</span>
      </div>
      {err && <p className="error">{err}</p>}
      {msg && <p className="ok">{msg}</p>}
      <div className="manage-form">
        <input
          aria-label="ابحث بالاسم"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث بالاسم… (طبيب، عيادة، تخصص، خدمة)"
        />
        {busy ? (
          <p>بنحمّل…</p>
        ) : (
          (Object.keys(TITLES) as Kind[]).map((kind) => {
            const list = filtered[kind];
            const isOpen = openKind === kind || (q.trim() !== '' && list.length > 0);
            return (
              <div key={kind} style={{ borderBlockEnd: '1px solid var(--c-line)', paddingBlock: 8 }}>
                <button
                  type="button"
                  onClick={() => setOpenKind(openKind === kind ? null : kind)}
                  style={{
                    display: 'flex',
                    gap: 10,
                    width: '100%',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background: 'none',
                    border: 0,
                    font: 'inherit',
                    fontWeight: 700,
                    minHeight: 44,
                    cursor: 'pointer',
                  }}
                >
                  <span>
                    {TITLES[kind]}{' '}
                    <span style={{ color: 'var(--c-muted)', fontWeight: 400, fontSize: 'var(--fs-small)' }}>
                      ({rows[kind].length}
                      {hidden(kind) ? ` · مخفي ${hidden(kind)}` : ''})
                    </span>
                  </span>
                  <span aria-hidden="true">{isOpen ? '▲' : '▼'}</span>
                </button>
                {isOpen && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {list.length === 0 && <p className="hint">مفيش نتايج.</p>}
                    {list.map((row) => (
                      <label
                        key={row.id}
                        style={{ display: 'flex', gap: 10, alignItems: 'center', minHeight: 44, opacity: row.on ? 1 : 0.55 }}
                      >
                        <input
                          type="checkbox"
                          checked={row.on}
                          disabled={!row.toggleable}
                          aria-label={`${row.name} ظاهر`}
                          onChange={() => {
                            if (row.toggleable) void toggle(kind, row);
                          }}
                        />
                        <span style={{ flex: 1 }}>
                          {row.name}
                          {row.note ? <span style={{ color: 'var(--c-muted)', fontSize: 'var(--fs-micro)' }}> — {row.note}</span> : null}
                        </span>
                        {row.why && <span style={{ color: 'var(--c-muted)', fontSize: 'var(--fs-micro)' }}>{row.why}</span>}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
