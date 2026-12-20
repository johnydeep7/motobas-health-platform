'use client';

import { createContext, useContext } from 'react';
import { DEFAULT_NAV, type NavItem } from '../_lib/site-nav';
import type { ContactChannel } from '../_lib/site-contact';

/**
 * What the header needs from the owner's settings: the links he keeps, in his order, and the ways to reach him.
 *
 * The root layout reads both on the server and hands them down once, so the header draws them on the first paint
 * instead of filling in after the page is interactive. Until then, and on any page rendered outside the layout, the
 * defaults are the same four links, so the header is never empty.
 */
type Chrome = { nav: NavItem[]; channels: ContactChannel[] };

const ChromeContext = createContext<Chrome>({ nav: DEFAULT_NAV, channels: [] });

export function SiteChromeProvider({ nav, channels, children }: { nav: NavItem[]; channels: ContactChannel[]; children: React.ReactNode }) {
  return <ChromeContext.Provider value={{ nav, channels }}>{children}</ChromeContext.Provider>;
}

export const useSiteChrome = () => useContext(ChromeContext);
