'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

/** Search box that updates the results on every keystroke, from the first character. Keeps the village filter. */
export default function LiveSearchBox({ initial, villageId }: { initial: string; villageId?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const last = useRef(initial);
  useEffect(() => { if (initial !== last.current) { last.current = initial; setValue(initial); } }, [initial]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const go = (text: string) => {
    last.current = text.trim();
    const u = new URLSearchParams();
    if (text.trim()) u.set('q', text.trim());
    if (villageId) u.set('villageId', villageId);
    const s = u.toString();
    startTransition(() => router.replace(s ? `/search?${s}` : '/search', { scroll: false }));
  };
  return <form className="search" action="/search" role="search" onSubmit={(e) => { e.preventDefault(); if (timer.current) clearTimeout(timer.current); go(value); }}>
    <label className="sr-only" htmlFor="q">عبارة البحث</label>
    <input id="q" name="q" value={value} autoComplete="off" placeholder="اسم الطبيب أو التخصص أو الخدمة" aria-busy={pending}
      onChange={(e) => { const v = e.target.value; setValue(v); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => go(v), 120); }} />
    {villageId ? <input type="hidden" name="villageId" value={villageId} /> : null}
    <button type="submit">بحث</button>
  </form>;
}
