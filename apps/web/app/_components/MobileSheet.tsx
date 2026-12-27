'use client';

import { useEffect, useRef } from 'react';
import NavIcon from './NavIcon';
import type { NavIconName } from './NavIcon';

/**
 * The sheet that rises from the bottom of a phone screen.
 *
 * It covers the whole width, and the scrim behind it covers the header too, because a sheet that leaves the page's own
 * chrome bright and clickable above it is a sheet the thumb can leave by accident. Escape closes it, a tap on the scrim
 * closes it, and the page behind does not scroll while it is open. The close control is where the thumb already is, and
 * the focus starts on it, so a screen reader opens on the way out rather than on the last row.
 */
export type SheetRow = {
  key: string;
  label: string;
  icon?: NavIconName;
  /** A row that leaves the page is a link; a row that changes what is on screen is a button. */
  href?: string;
  onSelect?: () => void;
  /** Destructive: it is drawn in the danger colour and sits last. */
  danger?: boolean;
};

export type SheetGroup = { title: string; rows: SheetRow[] };

export default function MobileSheet({
  open,
  title,
  groups,
  onClose,
}: {
  open: boolean;
  title: string;
  groups: SheetGroup[];
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open) {
      // Give the page its scroll back, and put the focus where it came from.
      if (wasOpen.current) document.body.style.removeProperty('overflow');
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="m-sheet-layer">
      {/* The scrim is a button so a tap anywhere on it closes, and so a keyboard can reach the same way out. */}
      <button type="button" className="m-sheet-scrim" aria-label="اقفل" tabIndex={-1} onClick={onClose} />
      <div className="m-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="m-sheet-grab" aria-hidden="true" />
        <div className="m-sheet-head">
          <h2>{title}</h2>
          <button type="button" className="m-sheet-close" aria-label="اقفل" ref={closeRef} onClick={onClose}>
            <NavIcon name="close" size={20} />
          </button>
        </div>
        {groups.map((group) => (
          <div className="m-sheet-group" key={group.title}>
            <p className="m-sheet-group-title">{group.title}</p>
            {group.rows.map((row) => {
              const body = (
                <>
                  {row.icon && !row.danger ? (
                    <span className="m-sheet-icon">
                      <NavIcon name={row.icon} size={20} />
                    </span>
                  ) : (
                    <span className="m-sheet-icon is-empty" aria-hidden="true" />
                  )}
                  <span className="m-sheet-label">{row.label}</span>
                  {row.danger ? null : <NavIcon name="chevron" size={18} className="m-sheet-chevron" />}
                </>
              );
              return row.href ? (
                <a
                  key={row.key}
                  className={`m-sheet-row${row.danger ? ' is-danger' : ''}`}
                  href={row.href}
                  data-sheet-row={row.key}
                  onClick={onClose}
                >
                  {body}
                </a>
              ) : (
                <button
                  key={row.key}
                  type="button"
                  className={`m-sheet-row${row.danger ? ' is-danger' : ''}`}
                  data-sheet-row={row.key}
                  onClick={() => {
                    onClose();
                    row.onSelect?.();
                  }}
                >
                  {body}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
