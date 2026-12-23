'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { isFiltering, type FilterOption, type FilterValue, type Suggestion } from '../_lib/directory-filter';
import { arabicDigits } from '../_lib/digits';

/**
 * The directory's filter panel: the search box with what it suggests as the visitor types, «مفتوح الآن», and one picker
 * each for the place type, the speciality, the village and the day. It draws the controls and nothing else — the page
 * decides what happens when one is picked, so /directory can re-render its list and a village page can hide the cards it
 * already has.
 *
 * Nothing in the panel is folded: the search box, the switch and the pickers are all on screen at once, and the panel
 * is one row deep on a wide screen. A village list is 27 names long, so it is a picker rather than 27 chips — a wall of
 * chips is the crowding the panel was folded to avoid in the first place, and the search box already matches a village
 * name as you type. The speciality and the place type are chosen in the index above the list, so this panel does not
 * offer them twice: `hideSpecialty` and `hideKind` drop those pickers while that index is on the page.
 *
 * The day picker exists only when the directory really holds open times: its options are the days with times on them, so
 * a directory with no published times draws no day filter at all instead of offering days that lead nowhere.
 */
export default function DirectoryFilterBar({
  value,
  onChange,
  onReset,
  kinds,
  specialties,
  villages,
  days,
  dayLabel,
  suggestions,
  openCount,
  hideSpecialty,
  hideKind,
  shown,
  total,
}: {
  value: FilterValue;
  onChange: (patch: Partial<FilterValue>) => void;
  onReset: () => void;
  kinds: FilterOption[];
  specialties: FilterOption[];
  villages: FilterOption[];
  /** The days that hold a real open time, with how many places each leads to. Empty draws no day filter. */
  days?: FilterOption[];
  /** «النهاردة» / «بكرة» / the weekday and the date, in the visitor's own words. */
  dayLabel?: (day: string) => string;
  /** What to offer under the search box for what has been typed so far. */
  suggestions?: (q: string) => Suggestion[];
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
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const offered = useMemo(() => (open ? (suggestions?.(value.q) ?? []) : []), [open, suggestions, value.q]);

  // A click anywhere else closes the list, so a suggestion never floats over the places the visitor is reading.
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  // Scrolling closes it too. The list floats over the first results, so a visitor who has read the suggestions and moved
  // on to the places must not have the list still lying over the card they are reaching for: the tap aimed at a card
  // landed on a suggestion row instead, which opened a different place.
  useEffect(() => {
    if (!open) return;
    const scrolled = () => setOpen(false);
    window.addEventListener('scroll', scrolled, { passive: true });
    return () => window.removeEventListener('scroll', scrolled);
  }, [open]);

  const pick = (suggestion: Suggestion) => {
    // A place is a link and the browser follows it; the two filters are applied here.
    if (suggestion.href) {
      window.location.assign(suggestion.href);
      return;
    }
    onChange(suggestion.patch);
    setOpen(false);
    setActive(-1);
  };

  const picker = (
    id: string,
    label: string,
    allLabel: string,
    options: FilterOption[],
    current: string,
    apply: (v: string) => void,
    labelOf?: (v: string) => string,
  ) => {
    if (options.length < 2) return null;
    const sum = options.reduce((n, o) => n + o.count, 0);
    // The label sits beside the select rather than around it: a wrapping label would take the options into its own
    // text and leave the control with no name a screen reader can say.
    return (
      <div className="filter-select">
        <label className="filter-select-label" htmlFor={id}>
          {label}
        </label>
        <select id={id} value={current} onChange={(e) => apply(e.target.value)} data-filter-picker={id}>
          {/* Every number in the panel is Arabic-Indic: the page's own count is, and one page cannot print two systems. */}
          <option value="">
            {allLabel} ({arabicDigits(sum)})
          </option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {labelOf ? labelOf(o.value) : o.label} ({arabicDigits(o.count)})
            </option>
          ))}
        </select>
      </div>
    );
  };

  return (
    <section className="dir-filters" aria-label="فلترة الأماكن">
      <div className="filter-row">
        <div className="search dir-search" ref={box}>
          <label className="sr-only" htmlFor="dir-q">
            ابحث في الأماكن
          </label>
          <input
            id="dir-q"
            type="search"
            value={value.q}
            autoComplete="off"
            placeholder="ابحث في الأماكن أو القرية"
            role="combobox"
            aria-expanded={offered.length > 0}
            aria-controls="dir-suggest"
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `dir-suggest-${active}` : undefined}
            onChange={(e) => {
              onChange({ q: e.target.value });
              setOpen(true);
              setActive(-1);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setOpen(false);
                setActive(-1);
                return;
              }
              if (!offered.length) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((i) => (i + 1) % offered.length);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((i) => (i <= 0 ? offered.length - 1 : i - 1));
              } else if (e.key === 'Enter' && active >= 0) {
                e.preventDefault();
                pick(offered[active]);
              }
            }}
          />
          {value.q && (
            <button
              type="button"
              onClick={() => {
                onChange({ q: '' });
                setOpen(false);
              }}
            >
              مسح
            </button>
          )}
          {offered.length > 0 && (
            <ul className="dir-suggest" id="dir-suggest" role="listbox" aria-label="اقتراحات البحث" data-dir-suggest>
              {offered.map((s, i) => (
                <li
                  key={`${s.hint}-${s.label}`}
                  id={`dir-suggest-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={`dir-suggest-item${i === active ? ' is-active' : ''}`}
                >
                  {/* A place's row is a real link, so a tap opens the place whether it comes from a finger, a mouse or a
                screen reader — and a tap that closes the list can never swallow the one the visitor meant. */}
                  {s.href ? (
                    <a className="dir-suggest-open" href={s.href}>
                      <span className="dir-suggest-label">{s.label}</span>
                      <span className="dir-suggest-hint">{s.hint}</span>
                    </a>
                  ) : (
                    <button type="button" className="dir-suggest-pick" onClick={() => pick(s)}>
                      <span className="dir-suggest-label">{s.label}</span>
                      <span className="dir-suggest-hint">{s.hint}</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        {openCount > 0 && (
          <button
            type="button"
            className="filter-switch"
            aria-pressed={value.openOnly}
            data-dir-open-toggle
            onClick={() => onChange({ openOnly: !value.openOnly })}
          >
            مفتوح الآن<span className="n">{arabicDigits(openCount)}</span>
          </button>
        )}
        {!hideKind && picker('dir-kind', 'النوع', 'كل الأنواع', kinds, value.kind, (kind) => onChange({ kind }))}
        {!hideSpecialty &&
          picker('dir-specialty', 'التخصص', 'كل التخصصات', specialties, value.specialty, (specialty) => onChange({ specialty }))}
        {picker('dir-village', 'القرية', 'كل الأماكن', villages, value.village, (village) => onChange({ village }))}
        {days && picker('dir-day', 'اليوم', 'كل الأيام', days, value.day ?? '', (day) => onChange({ day }), dayLabel)}
      </div>
      {/* Nothing is filtered: the count is already said above the list, so this row would only repeat it. It appears the
        moment a filter is on, with the way back — and takes 41px of the first screen back when it is not. */}
      {filtering && (
        <div className="dir-filter-foot">
          <span className="dir-filter-count" aria-live="polite">{`يظهر ${arabicDigits(shown)} من ${arabicDigits(total)} مكانًا`}</span>
          <button type="button" className="dir-filter-reset" onClick={onReset}>
            مسح الفلاتر
          </button>
        </div>
      )}
    </section>
  );
}
