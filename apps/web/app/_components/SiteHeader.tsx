import BrandLockup from './BrandLockup';
import BackButton from './BackButton';

/**
 * The one header every page outside the home page draws.
 *
 * The home page set the site's visual language: the real brand mark, one row of links at the reading edge, and the warm
 * accent kept for the one action a visitor came for. Every other page used to hand-roll its own `<header>`: 25 of them,
 * with 20 different link sets, the brand as a bare word and no mark at all. This is that header, once.
 *
 * A page that really needs its own link passes it in `extra` instead of writing a second header. The current page is a
 * `label`, drawn as text rather than a link, which is what the hand-rolled headers did with a `<span>`.
 *
 * Under it comes the way back. Every page outside the home page draws this header, so the one place that adds the back
 * control is the one place every inner page already shares, and the home page — which keeps its own header — is the one
 * page that does not get it.
 */
export type NavLink = { href: string; label: string };

/** The public links, in the order the home page puts them. Every page keeps the same five, so the site reads as one place. */
export const PUBLIC_NAV: NavLink[] = [
  { href: '/search', label: 'البحث' },
  { href: '/directory', label: 'الدليل' },
  { href: '/manage-booking', label: 'اعرف دورك' },
  { href: '/register-clinic', label: 'سجّل مكانك' },
  { href: '/contact', label: 'تواصل' },
];

export default function SiteHeader({
  label,
  extra = [],
  nav = 'public',
  cta = true,
  children,
}: {
  /** The page the visitor is on, drawn as text at the end of the link row. */
  label?: string;
  /** Links this page alone needs, kept after the shared ones. */
  extra?: NavLink[];
  /** 'public' draws the shared five; 'none' leaves only this page's own links (the staff and admin panels). */
  nav?: 'public' | 'none';
  /** The one action: «احجز موعدًا». Off inside the staff and admin panels. */
  cta?: boolean;
  /** A slot at the header's edge, such as the staff notification bell. */
  children?: React.ReactNode;
}) {
  const links = [...(nav === 'public' ? PUBLIC_NAV : []), ...extra];
  return <>
    <header className="topbar site-header">
      <a href="/" className="brand-home" aria-label="ميعاد"><BrandLockup compact /></a>
      <nav className="top-links" aria-label="روابط الموقع">
        {/* The page you are on comes first: on a phone the row scrolls, and a label parked at the end scrolls out of sight. */}
        {label && <span className="top-current">{label}</span>}
        {links.map((link) => <a key={`${link.href}-${link.label}`} href={link.href}>{link.label}</a>)}
      </nav>
      {cta && <a className="btn btn-accent header-cta" href="/search">احجز موعدًا</a>}
      {children}
    </header>
    <BackButton />
  </>;
}
