'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * One band of a page: the vertical rhythm every section keeps, and the way a section arrives on screen.
 *
 * The rhythm is `--section-pad` (64px on the desk, 40px on a phone), the arrival is `--dur-reveal` / `--reveal-shift` /
 * `--reveal-stagger` — all in tokens.css. This component owns none of those numbers; it owns *when* the section becomes
 * visible. It carries no surface of its own: the page is the warm cream and the cards are the white laid on it.
 *
 * It hides nothing before the browser runs it: the hidden state is a class added here, so a visitor without JavaScript
 * (or a crawler) reads the whole page, and a visitor who asked their system for reduced motion never gets the class.
 */
export default function Section({
  children,
  id,
  plain = false,
  className,
  labelledBy,
}: {
  children: ReactNode;
  id?: string;
  /** Inside a panel or a sheet the section is not a band: it keeps the surface it sits on. */
  plain?: boolean;
  className?: string;
  labelledBy?: string;
}) {
  const ref = useRef<HTMLElement>(null);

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

  const classes = ['section', plain ? 'section--plain' : '', className ?? ''].filter(Boolean).join(' ');

  return (
    <section ref={ref} className={classes} id={id} aria-labelledby={labelledBy}>
      {children}
    </section>
  );
}
