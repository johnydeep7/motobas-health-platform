'use client';

import { Children, useState, useSyncExternalStore, type ReactNode } from 'react';

/** The width below which a chip row is a phone row: the same breakpoint the filter panel folds at. */
const PHONE = '(max-width: 700px)';

/** How many chips a phone shows before folding. Five rows of chips before the search box was too much page. */
const PHONE_LIMIT = 6;

function subscribe(onChange: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const query = window.matchMedia(PHONE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

const isPhone = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.(PHONE).matches);

/**
 * One row of filter chips.
 *
 * A wide screen wraps the row instead of scrolling it: a scroll track under a filter reads as clutter, and a chip
 * parked off the edge is a filter the visitor cannot see. A row longer than a reader scans at once keeps its tail
 * behind «المزيد»; the chips stay in the page while folded, so a crawler and a keyboard still reach them, and a reader
 * whose browser runs no script sees the whole row (the <noscript> rule below opens the fold).
 *
 * A phone folds earlier than a wide screen: six chips are two rows, which keeps the way of browsing on screen instead
 * of pushing the search box and the first place a screen and a half down the page.
 */
export default function ChipRow({ label, children, limit = 12 }: {
  /** What the row filters, for a screen reader: «التخصص», «القرية أو البلد». */
  label: string;
  /** The chips, in order. The first `limit` stay in view on a wide screen; the rest fold. */
  children: ReactNode[];
  limit?: number;
}) {
  const [open, setOpen] = useState(false);
  // The server draws the wide-screen row; a phone folds it further as soon as the browser says how wide it is.
  const phone = useSyncExternalStore(subscribe, isPhone, () => false);
  const shown = phone ? Math.min(limit, PHONE_LIMIT) : limit;
  // Children.toArray flattens a mapped list into the chips themselves, so the count is chips, not call sites.
  const chips = Children.toArray(children);
  // A row two chips over the limit is not worth a button; it simply wraps.
  const foldable = chips.length > shown + 2;
  const head = foldable ? chips.slice(0, shown) : chips;
  const tail = foldable ? chips.slice(shown) : [];

  return <div className="dir-filter-row" role="group" aria-label={label}>
    {head}
    {tail.length > 0 && <div className={open ? 'dir-chip-tail is-open' : 'dir-chip-tail'}>{tail}</div>}
    {tail.length > 0 && <button type="button" className="dir-filter-tab dir-more-chips"
      aria-expanded={open} onClick={() => setOpen((o) => !o)} data-chips-more>
      {open ? 'أقل' : <>المزيد<span className="n">{tail.length}</span></>}
    </button>}
    <noscript><style>{'.dir-chip-tail{display:contents!important}.dir-more-chips{display:none!important}'}</style></noscript>
  </div>;
}
