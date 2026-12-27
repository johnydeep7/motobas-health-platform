'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import NavIcon from './NavIcon';
import type { NavIconName } from './NavIcon';

/**
 * The sheet that rises from the bottom of a phone screen.
 *
 * It covers the whole width, and the scrim behind it covers the header too, because a sheet that leaves the page's own
 * chrome bright and clickable above it is a sheet the thumb can leave by accident. Escape closes it, a tap on the scrim
 * closes it, and the page behind does not scroll while it is open. The close control is where the thumb already is, and
 * the focus starts on it, so a screen reader opens on the way out rather than on the last row.
 *
 * Two things the sheet does besides listing rows:
 *
 * - **A second view inside the same sheet.** A row that carries a `detail` swaps the sheet's body for that view instead
 *   of closing the sheet and sending the person somewhere else: the surface, the scrim and the focus never leave, and
 *   the way back is one control in the same place the close control was. Leaving the sheet from a second view closes
 *   the sheet, not the view, so nothing is left half-open.
 * - **A full-screen state.** A second view, or a long list, gets the whole screen (`is-full`): same sheet, same title
 *   position, no rounded corners and no gap. It is a class on the same element, so nothing is measured and nothing
 *   moves: the title stays exactly where it was.
 *
 * When the sheet closes, the focus goes back to whatever opened it, which is the rule for every dialog on the site.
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
  /**
   * A second view inside the same sheet. The row opens it instead of acting on the page, and the sheet's head becomes
   * «رجوع» plus this title.
   */
  detail?: { title: string; body: ReactNode | ((close: () => void) => ReactNode) };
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
  const backRef = useRef<HTMLButtonElement | null>(null);
  const wasOpen = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const rowRefs = useRef(new Map<string, HTMLElement | null>());
  const [detail, setDetail] = useState<SheetRow | null>(null);
  const [full, setFull] = useState(false);

  useEffect(() => {
    if (!open) {
      // Give the page its scroll back, and put the focus where it came from.
      if (wasOpen.current) {
        document.body.style.removeProperty('overflow');
        const back = opener.current;
        if (back && typeof back.focus === 'function') back.focus();
        setDetail(null);
        setFull(false);
      }
      wasOpen.current = false;
      return;
    }
    if (!wasOpen.current) {
      // The element that opened the sheet is remembered before the focus moves into it.
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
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

  // A second view puts the focus on the way back, and leaving it puts the focus back on the row that opened it. The
  // row does not exist while the view is showing, so the focus cannot be moved on the click itself: the row comes back
  // in the next render, and that is when it is reachable. `pendingRowFocus` is the row that is waiting for it.
  const pendingRowFocus = useRef<string | null>(null);
  useEffect(() => {
    if (!open) return;
    if (detail) {
      backRef.current?.focus();
      return;
    }
    const key = pendingRowFocus.current;
    if (!key) return;
    pendingRowFocus.current = null;
    const row = rowRefs.current.get(key);
    if (row && typeof row.focus === 'function') row.focus();
  }, [detail, open]);

  if (!open) return null;

  const openDetail = (row: SheetRow) => {
    setDetail(row);
    // A second view is a task, not a menu: it takes the screen instead of scrolling inside a strip of it.
    setFull(true);
  };

  const leaveDetail = () => {
    pendingRowFocus.current = detail?.key ?? null;
    setDetail(null);
    setFull(false);
  };

  // The row carries its second view one level down: the sheet reads the view, not the row.
  const detailView = detail?.detail ?? null;
  const headTitle = detailView ? detailView.title : title;

  return (
    <div className="m-sheet-layer">
      {/* The scrim is a button so a tap anywhere on it closes, and so a keyboard can reach the same way out. */}
      <button type="button" className="m-sheet-scrim" aria-label="اقفل" tabIndex={-1} onClick={onClose} />
      <div className={`m-sheet${full ? ' is-full' : ''}`} role="dialog" aria-modal="true" aria-label={headTitle}>
        <div className="m-sheet-grab" aria-hidden="true" />
        <div className="m-sheet-head">
          {detail ? (
            <button type="button" className="m-sheet-close" aria-label="رجوع" ref={backRef} onClick={leaveDetail}>
              <NavIcon name="back" size={20} />
            </button>
          ) : null}
          <h2>{headTitle}</h2>
          <span className="m-sheet-head-actions">
            {detail ? null : (
              <button type="button" className="m-sheet-size" aria-pressed={full} onClick={() => setFull((was) => !was)}>
                {full ? 'صغّر' : 'ملء الشاشة'}
              </button>
            )}
            <button type="button" className="m-sheet-close" aria-label="اقفل" ref={closeRef} onClick={onClose}>
              <NavIcon name="close" size={20} />
            </button>
          </span>
        </div>
        {detailView ? (
          <div className="m-sheet-detail">{typeof detailView.body === 'function' ? detailView.body(onClose) : detailView.body}</div>
        ) : (
          groups.map((group) => (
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
                const className = `m-sheet-row${row.danger ? ' is-danger' : ''}`;
                const remember = (node: HTMLElement | null) => {
                  rowRefs.current.set(row.key, node);
                };
                if (row.href) {
                  return (
                    <a key={row.key} className={className} href={row.href} data-sheet-row={row.key} ref={remember} onClick={onClose}>
                      {body}
                    </a>
                  );
                }
                return (
                  <button
                    key={row.key}
                    type="button"
                    className={className}
                    data-sheet-row={row.key}
                    ref={remember}
                    onClick={() => {
                      if (row.detail) {
                        openDetail(row);
                        return;
                      }
                      onClose();
                      row.onSelect?.();
                    }}
                  >
                    {body}
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
