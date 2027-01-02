/**
 * One icon set for the two phone navigations.
 *
 * The project draws its few icons by hand (see the mark in `theme.css`), and a screen that mixes a hand-drawn glyph with a
 * font icon and an emoji reads as unfinished. Every icon here is drawn on the same 24 box, with the same 1.8 stroke, the
 * same round cap and the same round join, so the five tabs, the sheet's rows and the admin sections are one family. An
 * icon that is not in this file does not exist: adding one means drawing it the same way.
 */
export type NavIconName =
  | 'calendar'
  | 'bookings'
  | 'reports'
  | 'clinic'
  | 'more'
  | 'globe'
  | 'star'
  | 'team'
  | 'card'
  | 'person'
  | 'lock'
  | 'search'
  | 'chevron'
  | 'back'
  | 'close'
  | 'mail'
  | 'shield'
  | 'pencil';

const PATHS: Record<NavIconName, React.ReactNode> = {
  // Today: a calendar page with the two rings that make it a calendar.
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="3" />
      <path d="M3.5 9.5h17M8 3.5v3M16 3.5v3" />
    </>
  ),
  // Bookings: a list of rows on a page.
  bookings: (
    <>
      <rect x="4.5" y="3.5" width="15" height="17" rx="3" />
      <path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4" />
    </>
  ),
  // Reports: three bars rising.
  reports: (
    <>
      <path d="M4.5 20h15" />
      <path d="M7.5 20v-5M12 20V8M16.5 20v-8" />
    </>
  ),
  // The clinic itself: a place with a door, and the cross that says it is medical.
  clinic: (
    <>
      <path d="M3.5 10.5 12 3.5l8.5 7" />
      <path d="M5.5 9.6V20h13V9.6" />
      <path d="M12 12v4M10 14h4" />
    </>
  ),
  // More: the three dots, the one icon that is not a picture of a thing.
  more: (
    <>
      <circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.2 2.4 3.3 5.3 3.3 8.5S14.2 18.1 12 20.5c-2.2-2.4-3.3-5.3-3.3-8.5S9.8 5.9 12 3.5Z" />
    </>
  ),
  star: <path d="M12 4l2.5 5.2 5.5.8-4 3.9 1 5.6-5-2.7-5 2.7 1-5.6-4-3.9 5.5-.8L12 4Z" />,
  team: (
    <>
      <circle cx="9" cy="8.5" r="3.2" />
      <path d="M3.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
      <path d="M16 5.7a3.2 3.2 0 0 1 0 5.9M17.5 14.9c1.7.6 2.8 2.2 3.2 4.6" />
    </>
  ),
  card: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="3" />
      <path d="M3 10h18M6.5 14.5h3" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="8.5" r="3.4" />
      <path d="M5.5 19.5c.7-3.4 3.2-5.3 6.5-5.3s5.8 1.9 6.5 5.3" />
    </>
  ),
  lock: (
    <>
      <rect x="4.5" y="10" width="15" height="10.5" rx="3" />
      <path d="M8 10V7.8a4 4 0 0 1 8 0V10M12 14v3" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" />
    </>
  ),
  // The affordance on a row that opens something: it points the way the row reads, which in RTL is left.
  chevron: <path d="M14.5 5.5 8 12l6.5 6.5" />,
  // The way back out of a section, the same chevron mirrored so it points to the reading edge.
  back: (
    <>
      <path d="M9.5 5.5 16 12l-6.5 6.5" />
      <path d="M4 12h12" opacity="0" />
    </>
  ),
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  mail: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="3" />
      <path d="m4.5 8 6.2 4.6a2.2 2.2 0 0 0 2.6 0L19.5 8" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3.5l7 2.6v5.3c0 4-2.8 7.4-7 9.1-4.2-1.7-7-5.1-7-9.1V6.1l7-2.6Z" />
      <path d="m8.8 12 2.3 2.3 4.1-4.2" />
    </>
  ),
  pencil: (
    <>
      <path d="M4.5 19.5h4l10-10a2.5 2.5 0 0 0-3.5-3.5l-10 10v3.5Z" />
      <path d="m13.5 7.5 3.5 3.5" />
    </>
  ),
};

/**
 * `size` is the drawn box; the stroke stays proportional, so a 20px icon in a row is the same drawing as a 24px one in
 * the tab bar rather than a thicker copy of it.
 */
export default function NavIcon({ name, size = 24, className }: { name: NavIconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
