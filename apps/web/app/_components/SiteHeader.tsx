'use client';

import { useState } from 'react';
import BrandLockup from './BrandLockup';
import BackButton from './BackButton';
import ContactMenu from './ContactMenu';
import { useSiteChrome } from './SiteChrome';
import { CONTACT_ITEM_ID } from '../_lib/site-nav';

/**
 * The one header the whole site draws, the home page included.
 *
 * Two rows, at every width. The first carries the mark and the name at the reading edge and «احجز موعدًا» at the far
 * end, because booking is the one action a visitor came for. The second carries the public links alone, full width, so
 * they never share a line with the brand or the action and never leave the screen behind a sideways swipe.
 *
 * The links are the owner's: he writes the words, sets the order and switches each one on or off in the panel, and this
 * draws whatever he kept. On 20 December he set the order to «اعرف دورك»، «سجل منشاتك»، «دخول الموظفين»، «تواصل»: the
 * queue first because that is what a patient comes back for, then a clinic that is not on the site yet, then the door
 * the staff open every morning, and last the ways to reach him. «تواصل» opens a menu rather than leaving the page, and
 * «الدليل» left the row because the home page is the directory.
 *
 * A panel that really needs its own links passes them in `extra` instead of writing a second header.
 */
export type NavLink = { href: string; label: string };

export default function SiteHeader({
  extra = [],
  nav = 'public',
  cta = true,
  back = true,
  children,
}: {
  /** Links this page alone needs, kept after the shared ones. */
  extra?: NavLink[];
  /** 'public' draws the links he kept; 'none' leaves only this page's own links (the staff and admin panels). */
  nav?: 'public' | 'none';
  /** The one action: «احجز موعدًا». Off inside the staff and admin panels. */
  cta?: boolean;
  /**
   * The «رجوع» row under the header. On by default; a panel whose own screen is the top level turns it off there,
   * because a way back from the first screen of a panel is a way out of the panel.
   */
  back?: boolean;
  /** A slot at the header's edge, such as the staff notification bell. */
  children?: React.ReactNode;
}) {
  const { nav: items, channels, logoUrl } = useSiteChrome();
  const links = nav === 'public' ? items : [];
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <>
      <header className="topbar site-header">
        <a href="/" className="brand-home" aria-label="ميعاد">
          {/* His own logo when he has uploaded one in «تحكم الموقع»; the mark drawn in the code otherwise. */}
          {logoUrl ? <img className="brand-logo" src={logoUrl} alt="ميعاد" height={34} /> : <BrandLockup compact />}
        </a>
        <nav className="top-links" aria-label="روابط الموقع">
          {links.map((item) =>
            item.id === CONTACT_ITEM_ID ? (
              <ContactMenu key={item.id} label={item.label} channels={channels} />
            ) : (
              <a key={item.id} href={item.href}>
                {item.label}
              </a>
            ),
          )}
          {extra.map((link) => (
            <a key={`${link.href}-${link.label}`} href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>
        {cta && (
          <a className="btn btn-accent header-cta" href="/search">
            احجز موعدًا
          </a>
        )}
        {/* The phone's row: two 40x40 doors and the menu. They are hidden on the desk by the stylesheet, where the
            same links already sit in the row above. */}
        <div className="header-actions">
          <a className="header-icon" href="/search" aria-label="ابحث">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
              <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2" />
              <path d="m16 16 4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </a>
          <a className="header-icon" href="/contact" aria-label="تواصل معنا">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
              <path
                d="M6.5 3.5h2.2l1.4 3.6-1.8 1.3a11.5 11.5 0 0 0 5.3 5.3l1.3-1.8 3.6 1.4v2.2a2.5 2.5 0 0 1-2.7 2.5A15.5 15.5 0 0 1 4 6.2 2.5 2.5 0 0 1 6.5 3.5Z"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
            </svg>
          </a>
          {links.length > 0 && (
            <button
              type="button"
              className="header-menu-button"
              aria-label="القائمة"
              aria-expanded={menuOpen}
              aria-controls="site-menu"
              onClick={() => setMenuOpen(true)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
                <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>
        {children}
      </header>
      {menuOpen && links.length > 0 && (
        <div className="header-menu" role="dialog" aria-modal="true" aria-label="روابط الموقع" id="site-menu">
          <div className="header-menu__panel">
            <button type="button" className="header-menu__close" aria-label="إغلاق" onClick={() => setMenuOpen(false)}>
              ✕
            </button>
            {links.map((item) =>
              item.id === CONTACT_ITEM_ID ? (
                <ContactMenu key={item.id} label={item.label} channels={channels} />
              ) : (
                <a key={item.id} href={item.href} onClick={() => setMenuOpen(false)}>
                  {item.label}
                </a>
              ),
            )}
            {extra.map((link) => (
              <a key={`menu-${link.href}-${link.label}`} href={link.href} onClick={() => setMenuOpen(false)}>
                {link.label}
              </a>
            ))}
            <a href="/search" onClick={() => setMenuOpen(false)}>
              احجز موعدًا
            </a>
          </div>
        </div>
      )}
      {back && <BackButton />}
    </>
  );
}
