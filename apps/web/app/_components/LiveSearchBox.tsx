'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

/** How long the box waits after the last letter before it asks the server for new results. */
const PAUSE_MS = 380;

/**
 * Search box that updates the results as he types, from the first character, but not letter by letter. Keeps the
 * village filter.
 *
 * Measured on the live site before this: the pause was 120 ms, so «دكتور» typed at a normal pace (about 250 ms a
 * letter) sent five requests, and each one is a full server render of the results, 0.3 to 1.1 s of work. A pause of a
 * third of a second is still shorter than the time it takes to look up from the keyboard, and it turns those five into
 * one or two.
 */
export default function LiveSearchBox({ initial, villageId }: { initial: string; villageId?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const last = useRef(initial);
  useEffect(() => {
    if (initial !== last.current) {
      last.current = initial;
      setValue(initial);
    }
  }, [initial]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const go = (text: string) => {
    const words = text.trim();
    // The same words he is already looking at: asking the server again would only redraw what is on the screen.
    if (words === last.current) return;
    last.current = words;
    const u = new URLSearchParams();
    if (words) u.set('q', words);
    if (villageId) u.set('villageId', villageId);
    const s = u.toString();
    startTransition(() => router.replace(s ? `/search?${s}` : '/search', { scroll: false }));
  };
  return (
    <form
      className="search"
      action="/search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (timer.current) clearTimeout(timer.current);
        go(value);
      }}
    >
      <label className="sr-only" htmlFor="q">
        عبارة البحث
      </label>
      <input
        id="q"
        name="q"
        value={value}
        autoComplete="off"
        placeholder="اسم الطبيب أو التخصص أو الخدمة"
        aria-busy={pending}
        onChange={(e) => {
          const v = e.target.value;
          setValue(v);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => go(v), PAUSE_MS);
        }}
      />
      {villageId ? <input type="hidden" name="villageId" value={villageId} /> : null}
      <button type="submit">بحث</button>
    </form>
  );
}
