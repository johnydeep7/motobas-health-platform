'use client';

import { isFiltering, type FilterOption, type FilterValue } from '../_lib/directory-filter';

/**
 * The directory's filter panel: the search box, «مفتوح دلوقتي», and one picker for the village, each carrying how many
 * places it leads to. It draws the controls and nothing else — the page decides what happens when one is picked, so
 * /directory can re-render its list and a village page can hide the cards it already has.
 *
 * Nothing in the panel is folded: the search box, the switch and the pickers are all on screen at once, and the panel
 * is one row deep on a wide screen. A village list is 27 names long, so it is a picker rather than 27 chips — a wall of
 * chips is the crowding the panel was folded to avoid in the first place, and the search box already matches a village
 * name as you type. The speciality and the place type are chosen in the index above the list, so this panel does not
 * offer them twice: `hideSpecialty` and `hideKind` drop those pickers while that index is on the page.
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
  /** The speciality index above already picks the speciality, so a second picker would only repeat it. */
  hideSpecialty?: boolean;
  /** The same index already picks the place type («صيدليات»، «معامل التحاليل»), so its picker would repeat it too. */
  hideKind?: boolean;
  /** How many places the visitor is looking at, and how many the directory holds. */
  shown: number;
  total: number;
}) {
  const filtering = isFiltering(value);

  const picker = (id: string, label: string, allLabel: string, options: FilterOption[], current: string, apply: (v: string) => void) => {
    if (options.length < 2) return null;
    const sum = options.reduce((n, o) => n + o.count, 0);
    // The label sits beside the select rather than around it: a wrapping label would take the options into its own
    // text and leave the control with no name a screen reader can say.
    return <div className="filter-select">
      <label className="filter-select-label" htmlFor={id}>{label}</label>
      <select id={id} value={current} onChange={(e) => apply(e.target.value)} data-filter-picker={id}>
        <option value="">{allLabel} ({sum})</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label} ({o.count})</option>)}
      </select>
    </div>;
  };

  return <section className="dir-filters" aria-label="فلترة الأماكن">
    <div className="filter-row">
      <div className="search dir-search">
        <label className="sr-only" htmlFor="dir-q">ابحث في الأماكن</label>
        <input id="dir-q" type="search" value={value.q} autoComplete="off" placeholder="ابحث في الأماكن أو القرية" onChange={(e) => onChange({ q: e.target.value })} />
        {value.q && <button type="button" onClick={() => onChange({ q: '' })}>مسح</button>}
      </div>
      {openCount > 0 && <button type="button" className="filter-switch" aria-pressed={value.openOnly}
        data-dir-open-toggle onClick={() => onChange({ openOnly: !value.openOnly })}>
        مفتوح دلوقتي<span className="n">{openCount}</span>
      </button>}
      {!hideKind && picker('dir-kind', 'النوع', 'كل الأنواع', kinds, value.kind, (kind) => onChange({ kind }))}
      {!hideSpecialty && picker('dir-specialty', 'التخصص', 'كل التخصصات', specialties, value.specialty, (specialty) => onChange({ specialty }))}
      {picker('dir-village', 'القرية', 'كل الأماكن', villages, value.village, (village) => onChange({ village }))}
    </div>
    {/* Nothing is filtered: the count is already said above the list, so this row would only repeat it. It appears the
        moment a filter is on, with the way back — and takes 41px of the first screen back when it is not. */}
    {filtering && <div className="dir-filter-foot">
      <span className="dir-filter-count" aria-live="polite">{`بيظهر ${shown} من ${total} مكان`}</span>
      <button type="button" className="dir-filter-reset" onClick={onReset}>مسح الفلاتر</button>
    </div>}
  </section>;
}
