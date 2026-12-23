import type { ReactNode } from 'react';

/**
 * One line icon per section of the directory.
 *
 * The grid on the home page is the town's medical ground in thirty-seven tiles, and a patient who reads Arabic slowly,
 * or reads the tile from arm's length on a phone, should still know which one is the dentist. So every section carries
 * a mark: a tooth for «أسنان», a child for «أطفال», a heart for «قلب وأوعية دموية», and the plainer medical mark for
 * the sections where a picture would only guess.
 *
 * Rules the set holds to, so thirty-seven drawings read as one set and not as three packs pasted together:
 *
 * - one 24x24 box, one stroke weight (1.6), round caps and joins, no fill anywhere, so an icon never outweighs the
 *   word beside it;
 * - the colour is `currentColor`, never a colour of its own: the tile decides it, and the same drawing serves the tile's
 *   small mark, a muted empty tile and anything else that asks for it later;
 * - nothing is fetched. The drawings are inline SVG in this file, so the grid adds no request, no font and no image;
 * - where a picture would be ambiguous the plainer medical mark wins. «غدد صماء وسكر» gets the thyroid outline rather
 *   than a sugar cube, and «أورام» gets the awareness ribbon rather than a cell.
 *
 * The set is keyed by the section key the API sends (`dental`, `children`, ...), which is the same key the admin panel
 * edits. A section the owner adds in the panel after this file was written is not an error: it draws the fallback mark,
 * so the grid never breaks and never leaves a tile without its picture.
 */

/** The generic mark: a medical cross in a rounded square, for a section this set has not drawn yet. */
const FALLBACK: ReactNode = (
  <>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
    <path d="M12 8.5v7M8.5 12h7" />
  </>
);

/** The drawings, one entry per section key. */
const ICONS: Record<string, ReactNode> = {
  dental: (
    <path d="M6 8.6c0-2.3 1.5-4.1 3.7-4.1 1 0 1.7.4 2.3.4s1.3-.4 2.3-.4C16.5 4.5 18 6.3 18 8.6c0 2.2-1.2 3.4-1.6 5.4-.3 1.5-.4 3.1-.9 4.6-.2.7-.6 1-1 .9-.5-.1-.7-.7-.9-1.5l-.6-2.4c-.2-.8-.5-1.2-1-1.2s-.8.4-1 1.2l-.6 2.4c-.2.8-.4 1.4-.9 1.5-.4.1-.8-.2-1-.9-.5-1.5-.6-3.1-.9-4.6C7.2 12 6 10.8 6 8.6Z" />
  ),
  children: (
    <>
      <circle cx="12" cy="7.4" r="2.9" />
      <path d="M7.2 20v-2.6a4.8 4.8 0 0 1 9.6 0V20" />
    </>
  ),
  internal: (
    <>
      <path d="M6.5 3.5v3.8a3 3 0 0 0 6 0V3.5" />
      <path d="M9.5 10.3v3.4a3.2 3.2 0 0 0 3.2 3.2h1.1" />
      <circle cx="16.6" cy="16.9" r="2.3" />
    </>
  ),
  obgyn: (
    <>
      <circle cx="10" cy="4.9" r="2.1" />
      <path d="M10 7v11.6" />
      <path d="M10 9.6c2.9 0 4.7 1.9 4.7 4.5 0 2.5-1.6 4.4-3.9 4.4H10" />
    </>
  ),
  ortho: (
    <>
      <path d="M8.4 15.6 15.6 8.4" />
      <circle cx="7.3" cy="14.5" r="1.75" />
      <circle cx="9.5" cy="16.7" r="1.75" />
      <circle cx="14.5" cy="7.3" r="1.75" />
      <circle cx="16.7" cy="9.5" r="1.75" />
    </>
  ),
  ent: (
    <path d="M9.2 20.2c-1.3-1-2-2.6-2-4.4 0-2.6.6-4.1.6-6.4 0-3.3 2.3-5.6 5.4-5.6 2.9 0 5 2 5 4.8 0 2.4-1.6 3.9-3.5 3.9-1.6 0-2.7-1.1-2.7-2.5 0-1.1.7-1.9 1.7-1.9" />
  ),
  eyes: (
    <>
      <path d="M2.9 12S6.5 6.7 12 6.7 21.1 12 21.1 12 17.5 17.3 12 17.3 2.9 12 2.9 12Z" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  derma: (
    <>
      <path d="M4 8.6c2.7-1.6 5.3-1.6 8 0s5.3 1.6 8 0" />
      <path d="M4 8.6v8.9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8.6" />
      <circle cx="9.2" cy="14" r="1.1" />
      <circle cx="14.6" cy="16.1" r="1.1" />
    </>
  ),
  cardio: <path d="M12 20.3S3.8 15.3 3.8 9.6a4.6 4.6 0 0 1 8.2-3 4.6 4.6 0 0 1 8.2 3c0 5.7-8.2 10.7-8.2 10.7Z" />,
  'internal-gastro': (
    <>
      <path d="M10 3.5v4.2c0 1.7-1.2 2.4-2.4 3.6-1.2 1.2-1.8 2.4-1.8 3.9 0 2.9 2.4 5.1 5.5 5.1 2.7 0 4.7-1.7 4.7-4 0-1.9-1.4-3.1-3.1-3.1-1.1 0-2 .6-2.4 1.5" />
    </>
  ),
  neuro: (
    <>
      <path d="M12 4.8v14.8" />
      <path d="M12 6.6c-1.2-1.3-3.1-1.3-4.3 0-1 1-1.1 2.4-.4 3.5-1.3.6-2.1 1.9-2.1 3.3 0 2.1 1.7 3.8 3.8 3.8H12" />
      <path d="M12 6.6c1.2-1.3 3.1-1.3 4.3 0 1 1 1.1 2.4.4 3.5 1.3.6 2.1 1.9 2.1 3.3 0 2.1-1.7 3.8-3.8 3.8H12" />
      <path d="M9.4 9.6c1.3 0 2.2.7 2.2 1.7M14.6 9.6c-1.3 0-2.2.7-2.2 1.7" />
    </>
  ),
  psych: (
    <>
      <path d="M15.6 20.2v-2.7c0-1 .3-1.5.9-2.2.9-1 1.5-2.2 1.5-3.7 0-3.3-2.7-6-6-6s-6 2.7-6 6c0 1.2.4 2.2 1 3.1.5.7.6 1.2.6 2.2v3.3" />
      <path d="M12 13.6c0-1.3-1.7-1.7-1.7-.4 0 .9 1.7 2.1 1.7 2.1s1.7-1.2 1.7-2.1c0-1.3-1.7-.9-1.7.4Z" />
    </>
  ),
  rheuma: (
    <>
      <circle cx="12" cy="12" r="2.5" />
      <path d="M10.2 10.2 6.8 6.8" />
      <path d="M13.8 13.8l3.4 3.4" />
      <path d="M5.4 8 8 5.4" />
      <path d="M16 18.6l2.6-2.6" />
    </>
  ),
  surgery: (
    <>
      <path d="M4.2 19.8 9.4 14.6" />
      <path d="M9.4 14.6 16.4 7.6a2.2 2.2 0 0 1 3.1 3.1l-7 7-3.1-3.1Z" />
    </>
  ),
  urology: (
    <>
      <path d="M8.4 4.6c2.2 0 3.7 1.8 3.7 4.2 0 2.5-1.6 4.4-3.7 4.4-1.8 0-3.2-1.6-3.2-3.8 0-2.6 1.4-4.8 3.2-4.8Z" />
      <path d="M10.8 12.6c.7 2.1 2 3.4 3.4 4" />
      <path d="M15 16.2c1.7 0 3 1.1 3 2.5s-1.3 2.4-3 2.4-3-1-3-2.4 1.3-2.5 3-2.5Z" />
    </>
  ),
  chest: (
    <>
      <path d="M12 4v5" />
      <path d="M11.2 9.1c-1.7 0-2.9 1.2-3.3 3l-.9 3.8c-.4 1.8.5 3.1 2.2 3.1 1.7 0 2.9-1.3 2.9-3.2V9.1Z" />
      <path d="M12.8 9.1c1.7 0 2.9 1.2 3.3 3l.9 3.8c.4 1.8-.5 3.1-2.2 3.1-1.7 0-2.9-1.3-2.9-3.2V9.1Z" />
    </>
  ),
  endocrine: (
    <>
      <path d="M12 9.5c-1.3-1.9-3.3-2.7-4.9-1.9-1.6.8-2 2.8-1 4.6 1.1 1.9 3.2 2.9 4.9 2.2" />
      <path d="M12 9.5c1.3-1.9 3.3-2.7 4.9-1.9 1.6.8 2 2.8 1 4.6-1.1 1.9-3.2 2.9-4.9 2.2" />
      <path d="M12 9.5v4.9" />
    </>
  ),
  nephro: (
    <path d="M8.4 8.4c0-2.5 1.8-4.4 4.2-4.4 3.3 0 5.6 3.5 5.6 8s-2.3 8-5.6 8c-2.4 0-4.2-1.9-4.2-4.4 0-1.7.8-2.6 1.6-3.4.8-.8 1.4-1.6 1.4-2.7 0-1.2-.6-2-1.4-2.8-.8-.8-1.6-1.4-1.6-2.3Z" />
  ),
  blood: <path d="M12 3.8s5.6 5.7 5.6 9.2a5.6 5.6 0 0 1-11.2 0C6.4 9.5 12 3.8 12 3.8Z" />,
  oncology: (
    <>
      <path d="M12 4.4c-2 0-3.3 1.7-2.5 3.5l2.5 4.7 2.5-4.7c.8-1.8-.5-3.5-2.5-3.5Z" />
      <path d="M12 12.6 8.7 19.6" />
      <path d="M12 12.6l3.3 7" />
    </>
  ),
  vascular: (
    <>
      <path d="M12 20.6V13" />
      <path d="M12 13c0-2.9-2.3-5.2-5.2-5.2H4.4" />
      <path d="M12 13c0-2.9 2.3-5.2 5.2-5.2h2.4" />
    </>
  ),
  neurosurgery: (
    <>
      <rect x="9.4" y="3.6" width="5.2" height="3.4" rx="1.2" />
      <rect x="9.4" y="10.3" width="5.2" height="3.4" rx="1.2" />
      <rect x="9.4" y="17" width="5.2" height="3.4" rx="1.2" />
      <path d="M12 7v3.3M12 13.7V17" />
    </>
  ),
  plastic: (
    <>
      <path d="M10.4 8.4c.4 3.1 1.5 4.2 4.6 4.6-3.1.4-4.2 1.5-4.6 4.6-.4-3.1-1.5-4.2-4.6-4.6 3.1-.4 4.2-1.5 4.6-4.6Z" />
      <path d="M17.8 3.6c.2 1.7.8 2.3 2.5 2.5-1.7.2-2.3.8-2.5 2.5-.2-1.7-.8-2.3-2.5-2.5 1.7-.2 2.3-.8 2.5-2.5Z" />
    </>
  ),
  physio: (
    <>
      <circle cx="8.8" cy="4.9" r="2" />
      <path d="M8.8 6.9v4.2" />
      <path d="M8.8 8.5 4.9 7.1" />
      <path d="M8.8 8.5l4.2-1.6" />
      <path d="M8.8 11.1l-2.4 4.6 1.4 4.2" />
      <path d="M8.8 11.1l3.2 3.4.6 5.4" />
    </>
  ),
  nutrition: (
    <>
      <path d="M12 8.4c-1-1.1-2.6-1.6-4-1-2 .8-3 3.1-2.4 5.5.7 2.7 2.7 5.5 4.5 6.4.8.4 1.4.4 2.2 0 1.8-.9 3.8-3.7 4.5-6.4.6-2.4-.4-4.7-2.4-5.5-1.4-.6-3-.1-4 1Z" />
      <path d="M12 8.2c0-2 1.2-3.5 3.2-4" />
    </>
  ),
  speech: (
    <>
      <rect x="3.6" y="5.6" width="16.8" height="10.8" rx="3" />
      <path d="M8.8 16.4v3.4l3.6-3.4" />
      <circle cx="9" cy="11" r=".9" />
      <circle cx="12" cy="11" r=".9" />
      <circle cx="15" cy="11" r=".9" />
    </>
  ),
  audiology: (
    <>
      <path d="M9.6 19.6c-1-.9-1.5-2.1-1.5-3.5 0-2 .5-3.2.5-5 0-2.7 1.8-4.5 4.2-4.5 2.2 0 3.8 1.5 3.8 3.6 0 1.9-1.2 3-2.7 3-1.2 0-2-.8-2-1.8 0-.8.5-1.4 1.3-1.4" />
      <path d="M17.4 7.4a7.6 7.6 0 0 1 0 9.2" />
      <path d="M20 5.2a11 11 0 0 1 0 13.6" />
    </>
  ),
  family: (
    <>
      <circle cx="8.6" cy="5.4" r="2.2" />
      <path d="M4.6 19.6v-4.1a4 4 0 0 1 8 0v4.1" />
      <circle cx="16.7" cy="8.7" r="1.7" />
      <path d="M14.1 19.6v-2.9a2.6 2.6 0 0 1 5.2 0v2.9" />
    </>
  ),
  geriatrics: (
    <>
      <circle cx="10.2" cy="5.2" r="2.2" />
      <path d="M10.2 7.4v4.1l-1.5 3.2v4.9" />
      <path d="M10.2 9.3l3.2 1.4" />
      <path d="M18.2 20.4V8.8a2.4 2.4 0 0 0-4.8 0" />
    </>
  ),
  sports: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M3.6 12h16.8" />
      <path d="M12 3.6c2.4 2 3.6 5 3.6 8.4s-1.2 6.4-3.6 8.4" />
    </>
  ),
  labs: (
    <>
      <path d="M7.6 3.6h8.8" />
      <path d="M8.8 3.6v11.2a3.2 3.2 0 0 0 6.4 0V3.6" />
      <path d="M8.8 12.2h6.4" />
    </>
  ),
  radiology: (
    <>
      <rect x="4.8" y="3.6" width="14.4" height="16.8" rx="2.2" />
      <path d="M12 6.4v11.2" />
      <path d="M10.4 9.2H8M10.4 12h-2.4M10.4 14.8H8M13.6 9.2H16M13.6 12h2.4M13.6 14.8H16" />
    </>
  ),
  pharmacy: (
    <g transform="rotate(-40 12 12)">
      <rect x="3.2" y="8.6" width="17.6" height="6.8" rx="3.4" />
      <path d="M12 8.6v6.8" />
    </g>
  ),
  hospital: (
    <>
      <path d="M5 20.4V9.4h14v11" />
      <path d="M12 3.4v5.4M9.8 6.1h4.4" />
      <path d="M10.2 20.4v-3.8h3.6v3.8" />
    </>
  ),
  optics: (
    <>
      <circle cx="7.4" cy="13.6" r="3.6" />
      <circle cx="16.6" cy="13.6" r="3.6" />
      <path d="M11 13.6h2" />
      <path d="M3.9 12.2 4.7 9.4" />
      <path d="M20.1 12.2l-.8-2.8" />
    </>
  ),
  supplies: (
    <>
      <rect x="3.4" y="7.6" width="17.2" height="12.2" rx="2.4" />
      <path d="M9.2 7.6V5.8a1.4 1.4 0 0 1 1.4-1.4h2.8a1.4 1.4 0 0 1 1.4 1.4v1.8" />
      <path d="M12 11v5.2M9.4 13.6h5.2" />
    </>
  ),
  homecare: (
    <>
      <path d="M3.8 11.2 12 4.4l8.2 6.8" />
      <path d="M5.8 10.4v9.2h12.4v-9.2" />
      <path d="M12 17.4s-2.5-1.5-2.5-3.1a1.5 1.5 0 0 1 2.5-.9 1.5 1.5 0 0 1 2.5.9c0 1.6-2.5 3.1-2.5 3.1Z" />
    </>
  ),
};

/**
 * The mark for one section. Decorative by design: the tile beside it already says «أسنان» in words, so a screen reader
 * hears the section once, not twice.
 */
export default function SpecialtyIcon({ name, className, size = 22 }: { name: string; className?: string; size?: number }) {
  return (
    <svg
      className={className}
      data-specialty-icon={name}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {ICONS[name] ?? FALLBACK}
    </svg>
  );
}
