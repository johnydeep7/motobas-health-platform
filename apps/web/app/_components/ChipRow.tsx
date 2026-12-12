'use client';

import { Children, useState, type ReactNode } from 'react';

/**
 * One row of filter chips.
 *
 * A wide screen wraps the row instead of scrolling it: a scroll track under a filter reads as clutter, and a chip
 * parked off the edge is a filter the visitor cannot see. A row longer than a reader scans at once keeps its tail
 * behind «المزيد»; the chips stay in the page while folded, so a crawler and a keyboard still reach them, and a reader
 * whose browser runs no script sees the whole row (the <noscript> rule below opens the fold).
 */
export default function ChipRow({ label, children, limit = 12 }: {
  /** What the row filters, for a screen reader: «التخصص», «القرية أو البلد». */
  label: string;
  /** The chips, in order. The first `limit` stay in view; the rest fold. */
  children: ReactNode[];
  limit?: number;
}) {
  const [open, setOpen] = useState(false);
  // Children.toArray flattens a mapped list into the chips themselves, so the count is chips, not call sites.
  const chips = Children.toArray(children);
  // A row two chips over the limit is not worth a button; it simply wraps.
  const foldable = chips.length > limit + 2;
  const head = foldable ? chips.slice(0, limit) : chips;
  const tail = foldable ? chips.slice(limit) : [];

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
