'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * The site's one scroll reveal: a section, or the cards of one grid, come in as they enter the screen.
 *
 * The shift itself is CSS (`components.css`, section 9) and every number in it is a token: how far it travels, how long
 * it takes, the curve, and the stagger between neighbours. This component only decides *when*.
 *
 * Two things it deliberately does not do. It never hides anything before the browser runs it — the hidden state is a
 * class this component adds, so a visitor without JavaScript, or a crawler, sees the whole page. And it does nothing at
 * all for a visitor who asked their system for reduced motion: no observer, no class, no transition.
 */
export default function Reveal({
  children,
  className,
  group = false,
  id,
}: {
  children: ReactNode;
  className?: string;
  /** True for a grid: the container stays still and its children come in one after the other. */
  group?: boolean;
  id?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      element.classList.add('is-revealed');
      return;
    }
    element.classList.add('reveal-armed');
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-revealed');
          observer.unobserve(entry.target);
        }
      },
      // A tenth of the way up from the bottom: the section is already being read when it arrives, not before it is seen.
      { rootMargin: '0px 0px -10% 0px', threshold: 0.08 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={className} id={id} {...(group ? { 'data-reveal-group': '' } : {})}>
      {children}
    </div>
  );
}
