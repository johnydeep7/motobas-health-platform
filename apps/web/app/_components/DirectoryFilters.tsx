'use client';

import { useEffect, useMemo, useState } from 'react';

export type FilterItem = { id: string; kind: string; specialtyAr: string; villageNameAr: string; search: string; openNow?: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null };

const norm = (s: string) => s.toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  .replace(/\s+/g, ' ').trim();

type Opt = { value: string; label: string; count: number };

/**
 * Customer-facing directory filters: kind, specialty and village, plus instant search.
 * All three are applied in the browser over the cards already on the page, so the result
 * changes from the first character and no request is made. Options show how many places
 * they lead to, so a filter never dead-ends at 119 rows.
 */
export default function DirectoryFilters({ items, kindLabels, initial, hideSpecialty }: {
  items: FilterItem[];
  kindLabels: Record<string, string>;
  initial: { kind?: string; specialty?: string; village?: string; q?: string; openNow?: boolean };
  /** The speciality index above already picks the speciality, so this row would only repeat it. */
  hideSpecialty?: boolean;
}) {
  const [kind, setKind] = useState(initial.kind ?? '');
  const [specialty, setSpecialty] = useState(initial.specialty ?? '');
  const [village, setVillage] = useState(initial.village ?? '');
  const [openOnly, setOpenOnly] = useState(initial.openNow === true);
  const [q, setQ] = useState(initial.q ?? '');

  const hay = useMemo(() => items.map((i) => ({ ...i, hay: norm(i.search) })), [items]);
  const needle = norm(q);

  const hit = (i: (typeof hay)[number], dims: { kind?: string; specialty?: string; village?: string; openOnly?: boolean }) =>
    (!dims.kind || i.kind === dims.kind)
    && (!dims.specialty || i.specialtyAr === dims.specialty)
    && (!dims.village || i.villageNameAr === dims.village)
    && (!dims.openOnly || i.openNow === 'OPEN')
    && (!needle || i.hay.includes(needle));

  const visible = useMemo(() => new Set(
    hay.filter((i) => hit(i, { kind, specialty, village, openOnly })).map((i) => i.id),
  ), [hay, kind, specialty, village, openOnly, needle]);
  /** How many places are open right now, so the filter never promises more than it can show. */
  const openCount = useMemo(() => hay.filter((i) => i.openNow === 'OPEN').length, [hay]);

  const kinds: Opt[] = useMemo(() => {
    const seen = new Map<string, number>();
    for (const i of hay) if (hit(i, { specialty, village })) seen.set(i.kind, (seen.get(i.kind) ?? 0) + 1);
    return [...seen.entries()].sort((a, b) => b[1] - a[1])
      .map(([value, count]) => ({ value, label: kindLabels[value] ?? value, count }));
  }, [hay, specialty, village, needle, kindLabels]);

  const specialties: Opt[] = useMemo(() => {
    const seen = new Map<string, number>();
    for (const i of hay) if (hit(i, { kind, village })) seen.set(i.specialtyAr, (seen.get(i.specialtyAr) ?? 0) + 1);
    return [...seen.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ar'))
      .map(([value, count]) => ({ value, label: value, count }));
  }, [hay, kind, village, needle]);

  const villages: Opt[] = useMemo(() => {
    const seen = new Map<string, number>();
    for (const i of hay) if (hit(i, { kind, specialty })) seen.set(i.villageNameAr, (seen.get(i.villageNameAr) ?? 0) + 1);
    return [...seen.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ar'))
      .map(([value, count]) => ({ value, label: value, count }));
  }, [hay, kind, specialty, needle]);

  const filtering = Boolean(kind || specialty || village || needle || openOnly);

  useEffect(() => {
    for (const card of Array.from(document.querySelectorAll<HTMLElement>('[data-dir-card]'))) {
      card.hidden = !visible.has(card.dataset.dirId ?? '');
    }
    for (const group of Array.from(document.querySelectorAll<HTMLElement>('[data-dir-group]'))) {
      const n = group.querySelectorAll<HTMLElement>('[data-dir-card]:not([hidden])').length;
      group.hidden = n === 0;
      const badge = group.querySelector<HTMLElement>('[data-dir-count]');
      if (badge) badge.textContent = `${n} مكان`;
    }
    const empty = document.querySelector<HTMLElement>('[data-dir-empty]');
    if (empty) empty.hidden = visible.size !== 0;
  }, [visible]);

  useEffect(() => {
    const u = new URLSearchParams();
    if (kind) u.set('kind', kind);
    if (specialty) u.set('specialty', specialty);
    if (village) u.set('village', village);
    if (openOnly) u.set('open', '1');
    if (needle) u.set('q', q);
    const s = u.toString();
    try { window.history.replaceState(null, '', s ? `/directory?${s}` : '/directory'); } catch { /* ignore */ }
  }, [kind, specialty, village, openOnly, needle, q]);

  const reset = () => { setKind(''); setSpecialty(''); setVillage(''); setOpenOnly(false); setQ(''); };

  const group = (label: string, allLabel: string, options: Opt[], value: string, onChange: (v: string) => void) => {
    if (options.length < 2) return null;
    const total = options.reduce((n, o) => n + o.count, 0);
    return <div className="dir-filter-group">
      <h3 className="dir-filter-label">{label}</h3>
      <div className="dir-filter-row" role="group" aria-label={label}>
        <button type="button" className="dir-filter-tab" aria-pressed={!value} onClick={() => onChange('')}>
          {allLabel}<span className="n">{total}</span>
        </button>
        {options.map((o) => <button key={o.value} type="button" className="dir-filter-tab"
          aria-pressed={value === o.value}
          disabled={o.count === 0 && value !== o.value}
          onClick={() => onChange(value === o.value ? '' : o.value)}>
          {o.label}<span className="n">{o.count}</span>
        </button>)}
      </div>
    </div>;
  };

  return <section className="dir-filters" aria-label="فلترة الأماكن">
    <div className="search dir-search">
      <label className="sr-only" htmlFor="dir-q">ابحث بالاسم أو التخصص</label>
      <input id="dir-q" type="search" value={q} autoComplete="off" placeholder="ابحث باسم المكان أو الدكتور أو التخصص أو القرية" onChange={(e) => setQ(e.target.value)} />
      {q && <button type="button" onClick={() => setQ('')}>مسح</button>}
    </div>
    {openCount > 0 && <div className="dir-filter-group">
      <h3 className="dir-filter-label">مفتوح دلوقتي</h3>
      <div className="dir-filter-row" role="group" aria-label="مفتوح دلوقتي">
        <button type="button" className="dir-filter-tab" aria-pressed={openOnly} data-dir-open-toggle onClick={() => setOpenOnly((v) => !v)}>
          مفتوح دلوقتي<span className="n">{openCount}</span>
        </button>
      </div>
    </div>}
    {group('نوع المكان', 'كل الأنواع', kinds, kind, setKind)}
    {!hideSpecialty && group('التخصص', 'كل التخصصات', specialties, specialty, setSpecialty)}
    {group('القرية أو البلد', 'كل الأماكن', villages, village, setVillage)}
    <div className="dir-filter-foot">
      <span className="dir-filter-count" aria-live="polite">{filtering ? `بيظهر ${visible.size} من ${items.length} مكان` : `${items.length} مكان`}</span>
      {filtering && <button type="button" className="dir-filter-reset" onClick={reset}>مسح الفلاتر</button>}
    </div>
  </section>;
}
