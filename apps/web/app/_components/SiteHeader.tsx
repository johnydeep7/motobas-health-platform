import BrandLockup from './BrandLockup';
import BackButton from './BackButton';

/**
 * The one header the whole site draws, the home page included.
 *
 * Two rows, at every width. The first carries the mark and the name at the reading edge and «احجز موعدًا» at the far
 * end, because booking is the one action a visitor came for. The second carries the public links alone, full width, so
 * they never share a line with the brand or the action and never leave the screen behind a sideways swipe.
 *
 * Three links, each a different journey: the directory to browse, the queue lookup for a patient who already booked, and
 * the facility sign-up. Contact, the trust page and the legal pages live in the footer every page draws.
 *
 * The staff door is the one exception: it sits in the header, a quiet word beside «احجز موعدًا», because the person who
 * needs it is the one who works here and opens the site every morning. It is a word, not a button, so it never competes
 * with the action next to it. On a 320px phone the first row cannot hold the mark, that word and a 44px button without
 * one of them clipping, so below 375px it moves to a thin strip above the brand row instead of shrinking either.
 *
 * The home page used to hand-write its own header with its own five links, two of them the same destination and one an
 * anchor that meant something else on every other page. It draws this one now, so the site reads as one place.
 *
 * A panel that really needs its own links passes them in `extra` instead of writing a second header.
 */
export type NavLink = { href: string; label: string };

/** The public links: three, in this order, the same on every page. */
export const PUBLIC_NAV: NavLink[] = [
  { href: '/directory', label: 'الدليل' },
  { href: '/#know-your-turn', label: 'اعرف دورك' },
  { href: '/register-clinic', label: 'سجّل مكانك' },
];

export default function SiteHeader({
  extra = [],
  nav = 'public',
  cta = true,
  children,
}: {
  /** Links this page alone needs, kept after the shared ones. */
  extra?: NavLink[];
  /** 'public' draws the shared three; 'none' leaves only this page's own links (the staff and admin panels). */
  nav?: 'public' | 'none';
  /** The one action: «احجز موعدًا». Off inside the staff and admin panels. */
  cta?: boolean;
  /** A slot at the header's edge, such as the staff notification bell. */
  children?: React.ReactNode;
}) {
  // The directory has a switch of its own: when it is off the page is not served, so its link is not drawn either.
  const directoryOn = process.env.PUBLIC_DIRECTORY_ENABLED === 'true';
  const publicLinks = PUBLIC_NAV.filter((link) => directoryOn || link.href !== '/directory');
  const links = [...(nav === 'public' ? publicLinks : []), ...extra];
  return <>
    <header className="topbar site-header">
      {/* Narrow phones only: the same door, above the brand row, where the first row has no width to spare. */}
      {cta && <div className="header-utility"><a href="/staff">دخول الموظفين</a></div>}
      <a href="/" className="brand-home" aria-label="ميعاد"><BrandLockup compact /></a>
      <nav className="top-links" aria-label="روابط الموقع">
        {links.map((link) => <a key={`${link.href}-${link.label}`} href={link.href}>{link.label}</a>)}
      </nav>
      {cta && <a className="header-staff" href="/staff">دخول الموظفين</a>}
      {cta && <a className="btn btn-accent header-cta" href="/search">احجز موعدًا</a>}
      {children}
    </header>
    <BackButton />
  </>;
}
