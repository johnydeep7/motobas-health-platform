'use client';

import type { MouseEvent } from 'react';
import { usePathname, useRouter } from 'next/navigation';

/**
 * The way back inside the site.
 *
 * The site had none: every page carried the header's links, and a patient who installed the site to their home screen
 * lost the browser's own back button and with it any way out of a page except tapping the brand. This is that way back,
 * small and at the top of the content.
 *
 * It goes back in the history it came through, and lands on the home page when there is no history to go back to — a
 * link opened straight from WhatsApp, a bookmark, or the app's own first screen. It is an ordinary link to the home page
 * underneath, so it still works with JavaScript off, and a modified click (new tab, download) is left to the browser.
 */
export default function BackButton() {
  const pathname = usePathname();
  const router = useRouter();

  // The home page is where back would land, so it does not offer one.
  if (pathname === '/') return null;

  const goBack = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // history.length counts the current entry, so one means this page is the first thing in the tab.
    if (typeof window !== 'undefined' && window.history.length > 1) router.back();
    else router.push('/');
  };

  return (
    <div className="back-row">
      <a href="/" className="back-button" onClick={goBack} aria-label="رجوع">
        {/* Arabic reads right to left, so the arrow that means «back» points right. */}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
          <path d="M9 5l7 7-7 7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>رجوع</span>
      </a>
    </div>
  );
}
