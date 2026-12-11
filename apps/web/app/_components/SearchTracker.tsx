'use client';

import { useEffect, useRef } from 'react';
import { track } from '../_lib/track';

/**
 * Counts one search. The words are the only thing kept, and the API stores them only when they are Arabic letters,
 * digits and spaces, so nothing else can ride along. It fires once per distinct query, not on every re-render.
 */
export default function SearchTracker({ query }: { query: string }) {
  const fired = useRef('');
  useEffect(() => {
    const words = query.trim().slice(0, 40);
    if (!words || fired.current === words) return;
    fired.current = words;
    track({ type: 'SEARCH', detail: words });
  }, [query]);
  return null;
}
