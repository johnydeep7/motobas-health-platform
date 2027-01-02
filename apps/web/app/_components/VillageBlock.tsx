'use client';

import { useEffect, useState, type ReactNode } from 'react';

/**
 * One speciality block on a village page: a native `<details>`, so it opens with no JavaScript, plus the one thing a
 * `<details>` cannot do by itself — open because the address says so.
 *
 * `/directory/village/إبيانة#أسنان` opens «أسنان» on the first paint, and the block follows the address as it changes:
 * a shared WhatsApp link, a search result, the browser's back and forward buttons. The `open` state lives in React
 * rather than being written onto the element by hand, because a value written by hand is the value the next render
 * undoes.
 *
 * Everything inside the block — every place, every card — is server-rendered and passed in as children, so nothing here
 * decides whether a place exists in the HTML.
 */
export default function VillageBlock({
  name,
  count,
  defaultOpen = false,
  children,
}: {
  name: string;
  count: number;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    const followHash = () => {
      let wanted: string;
      try {
        wanted = decodeURIComponent(window.location.hash.replace(/^#/, '')).trim();
      } catch {
        // A hash that is not valid percent-encoding is not a speciality name: nothing to open.
        return;
      }
      if (wanted && wanted === name) setOpen(true);
    };
    followHash();
    window.addEventListener('hashchange', followHash);
    window.addEventListener('popstate', followHash);
    return () => {
      window.removeEventListener('hashchange', followHash);
      window.removeEventListener('popstate', followHash);
    };
  }, [name]);

  return (
    <details
      className="village-block"
      id={name}
      data-village-block={name}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="village-block__head">
        <h2>{name}</h2>
        <span className="village-block__count" data-dir-count>
          {count} مكان
        </span>
      </summary>
      <div className="village-block__body">{children}</div>
    </details>
  );
}
