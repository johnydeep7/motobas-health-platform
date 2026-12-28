import type { ReactNode } from 'react';

/**
 * One band of a page: the vertical rhythm every section keeps, and the two surfaces they alternate between so two
 * neighbours never read as one block.
 *
 * The rhythm is `--section-pad` (64px on the desk, 40px on a phone) and the surfaces are `--c-section-a` and
 * `--c-section-b`, both in tokens.css. A page alternates them by passing `tone`: the caller owns the order, this owns
 * the measure.
 */
export default function Section({
  children,
  id,
  tone = 'a',
  plain = false,
  className,
  labelledBy,
}: {
  children: ReactNode;
  id?: string;
  /** 'a' is white, 'b' is the cool wash. Alternate them down the page. */
  tone?: 'a' | 'b';
  /** Inside a panel or a sheet the section is not a band: it keeps the surface it sits on. */
  plain?: boolean;
  className?: string;
  labelledBy?: string;
}) {
  const classes = ['section', tone === 'b' ? 'section--b' : '', plain ? 'section--plain' : '', className ?? '']
    .filter(Boolean)
    .join(' ');
  return (
    <section className={classes} id={id} aria-labelledby={labelledBy}>
      {children}
    </section>
  );
}
