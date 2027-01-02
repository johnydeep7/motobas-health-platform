import type { ReactNode } from 'react';

/**
 * The phone's bottom action bar: one action, always in reach, 64px tall, on the place and clinic pages.
 *
 * It draws nothing on a desk, where the action is already on the screen. The page that uses it adds `has-cta-bar` to its
 * content wrapper so the last line of the page is never hidden behind the bar.
 */
export default function StickyCtaBar({ children }: { children: ReactNode }) {
  return <div className="cta-bar">{children}</div>;
}
