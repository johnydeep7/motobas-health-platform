'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { groupPins } from '../_lib/map-pins';
import type { MapPlace } from '../_lib/map-pins';
import FacilityCard from './FacilityCard';
import SectionHeader from './SectionHeader';
import ResultCard from './ResultCard';
import { arabicDigits } from '../_lib/digits';
import { compareVillages } from '../_lib/village-order';
import { distanceMeters, formatDistance, sortByDistance, type VisitorPoint } from '../_lib/distance';
import { FAVORITES_EVENT, readFavorites } from '../_lib/favorites';
import DirectoryFilterBar from './DirectoryFilterBar';

// The map library loads only when a visitor asks for the map, so the list stays as light as it was.
const DirectoryMap = dynamic(() => import('./DirectoryMap'), { ssr: false });
import { cairoDayKey, relativeDayLabel } from '../_lib/cairo';
import { dayOptions, isFiltering, matching, optionsFor, suggestionsFor, withHay, type FilterValue } from '../_lib/directory-filter';

/** One open time, with the few words the card's sheet says before a patient confirms. */
export type BrowserSlot = {
  id: string;
  startsAt: string;
  serviceId: string;
  /** Only when the clinic verified its price: an unverified price is not a promise. */
  price?: number | null;
  currency?: string | null;
  serviceNameAr?: string | null;
};

/** A place as this page hands it to the browser: the card's own fields and the section it is filed under. */
export type BrowserPlace = {
  id: string;
  kind: string;
  nameAr: string;
  specialtyAr: string;
  villageNameAr: string;
  addressText: string | null;
  phone: string | null;
  verification: 'VERIFIED' | 'UNVERIFIED';
  openNow?: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null;
  /** The heading the place sits under: the speciality group while the owner's speciality layer is on, else its own label. */
  sectionAr: string;
  /** Everything the search box matches on, built once on the server. */
  search: string;
  photoUrl?: string | null;
  photoThumbUrl?: string | null;
  nextSlotAt?: string | null;
  bookingServiceId?: string | null;
  bookingMode?: string | null;
  isFeatured?: boolean;
  nextSlots?: BrowserSlot[] | null;
  /** The nearest open time of any kind, so the sheet opens on «أقرب موعد» as well as on a slot button. */
  nearestSlot?: BrowserSlot | null;
  /** The days this place has a real open time on, as Cairo day keys: what the day filter counts. */
  slotDays?: string[];
  latitude?: number | null;
  longitude?: number | null;
  /** How good the coordinate is, and what an approximate point stands for, both read from the record by the API. */
  coordinatePrecision?: 'exact' | 'approximate' | 'unknown';
  coordinateBasisAr?: string | null;
};

/** What a refusal is remembered under: the visitor said no once, so the page does not ask again. */
const NEAR_DENIED_KEY = 'motobas.near.denied';

/** How far a day key sits from today in Cairo: 0 today, 1 tomorrow. */
export function dayOffset(day: string, now: Date = new Date()): number {
  return Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${cairoDayKey(now)}T12:00:00Z`)) / 86_400_000);
}

/**
 * The directory's list: a page's worth of places on the first paint, and the filters over the whole directory.
 *
 * The page renders only the places on the current page, which is what keeps a page of the directory small; the rest
 * of the places stay one link away (`pageHrefs`), in a URL a crawler can follow. The filters and the search work on
 * every place the directory holds, not only the ones on this page: a search that matches four places shows all four
 * wherever they sit, and never asks the visitor to load another page to see them.
 */
export default function DirectoryBrowser({
  places,
  sectionOrder,
  kindLabels,
  initial,
  page,
  pageHrefs,
  pageSize,
  showPhoto,
  facilityCards,
  hideSpecialty,
  hideKind,
  group,
  showDayFilter,
  bookSheet,
  mapEnabled,
}: {
  places: BrowserPlace[];
  /** The speciality this page was opened for, as the address names it; kept in the address when a filter changes. */
  group?: string;
  /** The order the sections are drawn in — the order the API put the specialities in. */
  sectionOrder: string[];
  kindLabels: Record<string, string>;
  initial: { kind?: string; specialty?: string; village?: string; q?: string; openNow?: boolean; day?: string };
  /** The page being shown, counting from 1. */
  page: number;
  /** One href per page, page 1 first, so every page of the directory is a link a crawler can follow. */
  pageHrefs: string[];
  pageSize: number;
  showPhoto: boolean;
  /** The owner's card switch: the richer card, or the plain one the directory has always drawn. */
  facilityCards: boolean;
  /** The speciality index above the list already picks the speciality, so the filter row does not repeat it. */
  hideSpecialty?: boolean;
  /** The same index already picks the place type, so its chips would be the same choice a second time. */
  hideKind?: boolean;
  /** The owner's switch for the day filter: off, the panel is exactly the one it was. */
  showDayFilter?: boolean;
  /** The owner's switch for booking from the card: off, a time is a link to the booking page as before. */
  bookSheet?: boolean;
  /** The owner's switch for the map: off, the toggle and the map do not exist on the page at all. */
  mapEnabled?: boolean;
}) {
  const [value, setValue] = useState<FilterValue>({
    kind: initial.kind ?? '',
    specialty: initial.specialty ?? '',
    village: initial.village ?? '',
    openOnly: initial.openNow === true,
    q: initial.q ?? '',
    day: initial.day ?? '',
  });
  // List or map: the same places, two ways to read them. The list is always the page; the map never replaces it, so a
  // village with no coordinate keeps its places in the list below.
  const [view, setView] = useState<'list' | 'map'>('list');
  // «الأقرب ليك»: the visitor's own point, asked for only when they tap, and never asked again once they refuse.
  const [near, setNear] = useState<VisitorPoint | null>(null);
  const [nearState, setNearState] = useState<'idle' | 'asking' | 'denied'>('idle');
  // How many places the visitor saved on this device: the link carries the count, and it follows every heart.
  const [savedCount, setSavedCount] = useState(0);
  useEffect(() => {
    const sync = () => setSavedCount(readFavorites().length);
    sync();
    window.addEventListener(FAVORITES_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(FAVORITES_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  useEffect(() => {
    try {
      if (window.localStorage.getItem(NEAR_DENIED_KEY) === '1') setNearState('denied');
    } catch {
      /* private mode: nothing stored, nothing remembered */
    }
  }, []);
  const askForLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setNearState('denied');
      return;
    }
    setNearState('asking');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setNear({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        setNearState('idle');
        try {
          window.localStorage.removeItem(NEAR_DENIED_KEY);
        } catch {
          /* ignore */
        }
      },
      () => {
        // A refusal is an answer: the button goes away and nothing else on the page changes.
        setNearState('denied');
        try {
          window.localStorage.setItem(NEAR_DENIED_KEY, '1');
        } catch {
          /* ignore */
        }
      },
      { timeout: 8000, maximumAge: 60_000 },
    );
  };
  const showMap = Boolean(mapEnabled);
  // His order, applied to the directory itself: the centre's places come before a small village's when nothing is
  // filtered. The sort is stable, so places in the same village keep the API's order (featured first, then by name).
  const hay = useMemo(
    () =>
      withHay(places)
        .slice()
        .sort((a, b) => compareVillages(a.villageNameAr, b.villageNameAr)),
    [places],
  );
  const filtering = isFiltering(value);
  // Filtering looks at every place; browsing shows this page of them.
  const shown = useMemo(
    () => (filtering ? matching(hay, value) : hay.slice((page - 1) * pageSize, page * pageSize)),
    [filtering, hay, value, page, pageSize],
  );
  const openCount = useMemo(() => hay.filter((i) => i.openNow === 'OPEN').length, [hay]);
  const kinds = useMemo(() => optionsFor(hay, 'kind', value, (k) => kindLabels[k] ?? k), [hay, value, kindLabels]);
  const specialties = useMemo(() => optionsFor(hay, 'specialty', value), [hay, value]);
  const villages = useMemo(() => optionsFor(hay, 'village', value), [hay, value]);
  // Only the days that really hold an open time, and only while the owner's switch is on.
  const days = useMemo(() => (showDayFilter ? dayOptions(hay, value) : []), [showDayFilter, hay, value]);
  const dayLabel = (day: string) => relativeDayLabel(day, dayOffset(day));
  const suggest = useMemo(() => (q: string) => suggestionsFor(hay, q), [hay]);
  // What the map can draw: every place in the directory that carries a coordinate, or the filtered ones while a filter
  // is on - the map obeys the same filters as the list, because they are the same places.
  const mapPlaces = useMemo<MapPlace[]>(
    () =>
      (filtering ? shown : hay)
        .filter((p) => typeof p.latitude === 'number' && typeof p.longitude === 'number')
        .map((p) => ({
          id: p.id,
          nameAr: p.nameAr,
          kind: p.kind,
          villageNameAr: p.villageNameAr,
          latitude: p.latitude as number,
          longitude: p.longitude as number,
          coordinatePrecision: p.coordinatePrecision,
          coordinateBasisAr: p.coordinateBasisAr,
        })),
    [filtering, shown, hay],
  );

  // The distance of every shown place, and the list reordered by it: a place with no coordinate keeps its own order
  // at the end of its section instead of being dropped.
  const meters = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const p of shown) map.set(p.id, near ? distanceMeters(near, p) : null);
    return map;
  }, [shown, near]);
  const ordered = useMemo(() => (near ? sortByDistance(shown, near) : shown), [shown, near]);
  const sections = useMemo(() => {
    const groups = new Map<string, typeof shown>();
    for (const p of ordered) {
      const list = groups.get(p.sectionAr) ?? [];
      list.push(p);
      groups.set(p.sectionAr, list);
    }
    const rank = (name: string) => {
      const i = sectionOrder.indexOf(name);
      return i === -1 ? sectionOrder.length : i;
    };
    return [...groups.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
  }, [ordered, sectionOrder]);

  // The address follows the filters, so a filtered view can be shared or reloaded as it was — and it keeps the
  // speciality it arrived with. A visitor who lands on «أسنان», picks a village and copies the address must get
  // «أسنان في القرية», not the whole directory: the speciality is the way in, so losing it silently is losing the page.
  useEffect(() => {
    const u = new URLSearchParams();
    if (group) u.set('group', group);
    if (value.kind) u.set('kind', value.kind);
    if (value.specialty) u.set('specialty', value.specialty);
    if (value.village) u.set('village', value.village);
    if (value.openOnly) u.set('open', '1');
    if (value.day) u.set('day', value.day);
    if (value.q) u.set('q', value.q);
    const s = u.toString();
    try {
      window.history.replaceState(null, '', s ? `/directory?${s}` : '/directory');
    } catch {
      /* ignore */
    }
  }, [value, group]);

  const remaining = Math.max(0, places.length - page * pageSize);

  return (
    <>
      <DirectoryFilterBar
        value={value}
        onChange={(patch) => setValue((v) => ({ ...v, ...patch }))}
        onReset={() => setValue({ kind: '', specialty: '', village: '', openOnly: false, q: '', day: '' })}
        kinds={kinds}
        specialties={specialties}
        villages={villages}
        days={days}
        dayLabel={dayLabel}
        suggestions={suggest}
        openCount={openCount}
        hideSpecialty={hideSpecialty}
        hideKind={hideKind}
        shown={shown.length}
        total={places.length}
      />
      <div className="dir-near" role="group" aria-label="الأقرب ليك والمفضلة">
        <a className="dir-filter-tab" href="/favorites" data-favorites-link>
          المفضلة{savedCount > 0 && <span className="n">{arabicDigits(savedCount)}</span>}
        </a>
      </div>
      {nearState !== 'denied' && (
        <div className="dir-near" role="group" aria-label="الأقرب ليك">
          {near ? (
            <p className="note" data-near-note>
              مرتب حسب الأقرب ليك، والأماكن اللي إحداثياتها مش متسجلة في آخر القايمة.
            </p>
          ) : (
            <button type="button" className="dir-filter-tab" data-near-me disabled={nearState === 'asking'} onClick={askForLocation}>
              {nearState === 'asking' ? 'بنجيب موقعك…' : 'الأقرب ليك'}
            </button>
          )}
        </div>
      )}
      {showMap && (
        <div className="dir-view" role="group" aria-label="شكل العرض">
          <button
            type="button"
            className="dir-filter-tab"
            aria-pressed={view === 'list'}
            onClick={() => setView('list')}
            data-dir-view-list
          >
            قائمة
          </button>
          <button type="button" className="dir-filter-tab" aria-pressed={view === 'map'} onClick={() => setView('map')} data-dir-view-map>
            خريطة{mapPlaces.length > 0 && <span className="n">{arabicDigits(groupPins(mapPlaces).length)}</span>}
          </button>
        </div>
      )}
      {showMap && view === 'map' && (
        <section className="dir-map-panel" data-dir-map-panel>
          <DirectoryMap places={mapPlaces} picked={value.village} onPick={(village) => setValue((v) => ({ ...v, village }))} />
          {mapPlaces.length > 0 ? (
            <p className="note">
              الدبوس على المكان اللي إحداثياته متسجلة، واسم القرية مكتوب عليه. دوس على الدبوس تشوف أماكن القرية دي لوحدها في القائمة تحت.
            </p>
          ) : (
            <p className="note" data-dir-map-empty>
              مفيش مكان اتسجلت إحداثياته لسه، فمفيش دبوس على الخريطة. الأماكن كلها زي ما هي في القائمة تحت، ولما تتسجل إحداثيات مكان هيظهر
              دبوسه هنا.
            </p>
          )}
        </section>
      )}
      <section className="results-list" aria-live="polite">
        {sections.map(([section, list]) => (
          <section key={section} data-dir-group>
            <SectionHeader
              title={section}
              meta={
                <span className="section-head__meta" data-dir-count>
                  {list.length} مكان
                </span>
              }
            />
            <div className="directory-grid">
              {list.map((p) =>
                facilityCards ? (
                  <FacilityCard
                    key={p.id}
                    place={p}
                    showPhoto={showPhoto}
                    bookSheet={bookSheet}
                    day={value.day}
                    distanceMeters={meters.get(p.id) ?? null}
                  />
                ) : (
                  <ResultCard
                    key={p.id}
                    place={p}
                    kindLabel={kindLabels[p.kind] ?? 'مكان'}
                    search={p.search}
                    distanceMeters={meters.get(p.id) ?? null}
                  />
                ),
              )}
            </div>
          </section>
        ))}
        <div className="empty-state dir-empty" data-dir-empty hidden={!(filtering && shown.length === 0)}>
          <h2>مفيش مكان مطابق للفلاتر دي</h2>
          <p>الفلتر اللي مختاره مش لاقي مكان في الدليل. شيله وهترجع تشوف كل الأماكن تاني.</p>
          <p className="note">لو المكان نفسه مش موجود خالص، ابعتلنا اسمه من صفحة «تواصل» وهنراجعه ونضيفه.</p>
          <button
            type="button"
            className="btn btn-brand"
            onClick={() =>
              setValue({
                kind: '',
                specialty: initial.specialty ?? '',
                village: '',
                openOnly: false,
                q: '',
                day: '',
              })
            }
          >
            شيل الفلاتر
          </button>
        </div>
        {!filtering && pageHrefs.length > 1 && (
          <nav className="dir-pager" aria-label="صفحات الأماكن" data-dir-pager>
            {page < pageHrefs.length && (
              <a className="btn btn-brand dir-pager-more" href={pageHrefs[page]} rel="next">
                شوف باقي الأماكن<span className="n">{remaining}</span>
              </a>
            )}
            <div className="dir-filter-row" role="group" aria-label="صفحات الأماكن">
              <span className="note dir-pager-of">
                صفحة {page} من {pageHrefs.length}
              </span>
              {pageHrefs.map((href, i) => (
                <a
                  key={href}
                  className="dir-filter-tab"
                  href={href}
                  aria-current={i + 1 === page ? 'page' : undefined}
                  rel={i + 1 === page - 1 ? 'prev' : i + 1 === page + 1 ? 'next' : undefined}
                >
                  {i + 1}
                </a>
              ))}
            </div>
          </nav>
        )}
      </section>
    </>
  );
}
