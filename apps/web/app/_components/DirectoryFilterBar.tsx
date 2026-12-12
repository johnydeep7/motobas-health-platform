'use client';

import { useState } from 'react';
import ChipRow from './ChipRow';
import { isFiltering, type FilterOption, type FilterValue } from '../_lib/directory-filter';

/**
 * The directory's filter controls: the search box, «مفتوح دلوقتي», and the village chips, each carrying how many places
 * it leads to. It draws the controls and nothing else — the page decides what happens when one is picked, so /directory
 * can re-render its list and a village page can hide the cards it already has.
 *
 * The speciality and the place type are chosen in the index above the list, so this panel does not offer them twice:
 * `hideSpecialty` and `hideKind` drop those rows while that index is on the page.
 */
export default function DirectoryFilterBar({ value, onChange, onReset, kinds, specialties, villages, openCount, hideSpecialty, hideKind, shown, total }: {
  value: FilterValue;
  onChange: (patch: Partial<FilterValue>) => void;
  onReset: () => void;
  kinds: FilterOption[];
  specialties: FilterOption[];
  villages: FilterOption[];
  /** How many places are open right now; the switch is not offered when nobody published hours. */
  openCount: number;
  /** The speciality index above already picks the speciality, so this row would only repeat it. */
  hideSpecialty?: boolean;
  /** The same index already picks the place type («صيدليات», «معامل التحاليل»), so its chips would repeat it too. */
  hideKind?: boolean;
  /** How many places the visitor is looking at, and how many the directory holds. */
  shown: number;
  total: number;
}) {
  const filtering = isFiltering(value);
  // On a phone the chip rows are what makes the panel taller than the screen, so they sit behind one «فلتر» control.
  // The search box and «مفتوح دلوقتي» stay where they are: they are the two things a visitor reaches for.
  const [chipsOpen, setChipsOpen] = useState(false);
  const chosen = [
    !hideKind && kinds.find((o) => o.value === value.kind)?.label,
    !hideSpecialty && specialties.find((o) => o.value === value.specialty)?.label,
    villages.find((o) => o.value === value.village)?.label,
  ].filter((label): label is string => Boolean(label));

  const group = (label: string, allLabel: string, options: FilterOption[], current: string, apply: (v: string) => void) => {
    if (options.length < 2) return null;
    const sum = options.reduce((n, o) => n + o.count, 0);
    return <div className="dir-filter-group">
      <h3 className="dir-filter-label">{label}</h3>
      <ChipRow label={label}>
        <button type="button" className="dir-filter-tab" aria-pressed={!current} onClick={() => apply('')}>
          {allLabel}<span className="n">{sum}</span>
        </button>
        {options.map((o) => <button key={o.value} type="button" className="dir-filter-tab"
          aria-pressed={current === o.value}
          disabled={o.count === 0 && current !== o.value}
          onClick={() => apply(current === o.value ? '' : o.value)}>
          {o.label}<span className="n">{o.count}</span>
        </button>)}
      </ChipRow>
    </div>;
  };

  return <section className="dir-filters" aria-label="فلترة الأماكن">
    <div className="search dir-search">
      <label className="sr-only" htmlFor="dir-q">ابحث بالاسم أو التخصص</label>
      <input id="dir-q" type="search" value={value.q} autoComplete="off" placeholder="ابحث باسم المكان أو الدكتور أو التخصص أو القرية" onChange={(e) => onChange({ q: e.target.value })} />
      {value.q && <button type="button" onClick={() => onChange({ q: '' })}>مسح</button>}
    </div>
    {openCount > 0 && <div className="dir-filter-group">
      <h3 className="dir-filter-label">مفتوح دلوقتي</h3>
      <div className="dir-filter-row" role="group" aria-label="مفتوح دلوقتي">
        <button type="button" className="dir-filter-tab" aria-pressed={value.openOnly} data-dir-open-toggle onClick={() => onChange({ openOnly: !value.openOnly })}>
          مفتوح دلوقتي<span className="n">{openCount}</span>
        </button>
      </div>
    </div>}
    <div className="dir-more">
      <button type="button" className="dir-more-toggle" aria-expanded={chipsOpen} aria-controls="dir-more-groups"
        data-dir-more-toggle onClick={() => setChipsOpen((open) => !open)}>
        فلتر{chosen.length > 0 && <span className="n">{chosen.length}</span>}
        <span className="dir-more-caret" aria-hidden="true">{chipsOpen ? '▲' : '▼'}</span>
      </button>
      {/* What is applied stays readable while the chips are folded away, so nothing is hidden from the visitor. */}
      {chosen.length > 0 && <p className="dir-more-applied" data-dir-applied>{chosen.join(' · ')}</p>}
      <div id="dir-more-groups" className={chipsOpen ? 'dir-more-groups is-open' : 'dir-more-groups'}>
        {!hideKind && group('نوع المكان', 'كل الأنواع', kinds, value.kind, (kind) => onChange({ kind }))}
        {!hideSpecialty && group('التخصص', 'كل التخصصات', specialties, value.specialty, (specialty) => onChange({ specialty }))}
        {group('القرية أو البلد', 'كل الأماكن', villages, value.village, (village) => onChange({ village }))}
      </div>
    </div>
    <div className="dir-filter-foot">
      <span className="dir-filter-count" aria-live="polite">{filtering ? `بيظهر ${shown} من ${total} مكان` : `${total} مكان`}</span>
      {filtering && <button type="button" className="dir-filter-reset" onClick={onReset}>مسح الفلاتر</button>}
    </div>
  </section>;
}
