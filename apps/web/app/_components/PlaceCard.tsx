import type { ReactNode } from 'react';
import { PlaceName } from '../_lib/place-name';

/**
 * The place card, in one fixed order on every surface that draws a place:
 *
 *   1. the kind badge and the speciality on one line
 *   2. the name
 *   3. the address, in the muted small type
 *   4. «أقرب ميعاد» — the first thing the eye lands on after the name
 *   5. the phone, with its icon
 *   6. a hairline, then the actions
 *
 * The home page and the directory used to draw two different cards from two copies of the same markup. They now compose
 * these pieces, so the order is written once and the sizes come from tokens.css. The pieces hold no state: a card that
 * needs behaviour (the booking sheet) puts it on the piece it belongs to.
 */

export function PlaceCardTags({ children }: { children: ReactNode }) {
  return <div className="place-card__tags">{children}</div>;
}

export function PlaceCardTitle({ href, name }: { href?: string; name: string }) {
  return (
    <h3 className="place-card__title">
      {href ? (
        <a href={href}>
          <PlaceName name={name} />
        </a>
      ) : (
        <PlaceName name={name} />
      )}
    </h3>
  );
}

/** The area and the kind under the name. A card with nothing to put here draws nothing. */
export function PlaceCardAddress({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p className="place-card__address">{children}</p>;
}

/** «أقرب ميعاد»: a link when it leads somewhere, a button when it opens the booking sheet. */
export function PlaceCardSlot({
  children,
  href,
  onClick,
  ariaLabel,
}: {
  children: ReactNode;
  href?: string;
  onClick?: () => void;
  ariaLabel?: string;
}) {
  if (href) {
    return (
      <a className="place-card__slot" href={href} aria-label={ariaLabel}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" className="place-card__slot" onClick={onClick} aria-label={ariaLabel}>
      {children}
    </button>
  );
}

export function PlaceCardPhone({ href, label }: { href: string; label: string }) {
  return (
    <a className="place-card__phone" href={href} dir="ltr">
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
        <path
          d="M6.5 3.5h2.2l1.4 3.6-1.8 1.3a11.5 11.5 0 0 0 5.3 5.3l1.3-1.8 3.6 1.4v2.2a2.5 2.5 0 0 1-2.7 2.5A15.5 15.5 0 0 1 4 6.2 2.5 2.5 0 0 1 6.5 3.5Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
      <span>{label}</span>
    </a>
  );
}

export function PlaceCardDivider() {
  return <hr className="place-card__divider" />;
}

export function PlaceCardActions({ children }: { children: ReactNode }) {
  return <div className="place-card__actions">{children}</div>;
}
