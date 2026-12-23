'use client';

import { useEffect, useState } from 'react';

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();

/** Instant text filter over the directory cards already on the page: results change from the first character typed. */
export default function DirectoryLiveFilter() {
  const [q, setQ] = useState('');
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    const needle = norm(q);
    const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-dir-card]'));
    let count = 0;
    for (const c of cards) {
      const hit = !needle || norm(c.dataset.search ?? '').includes(needle);
      c.hidden = !hit;
      if (hit) count++;
    }
    for (const g of Array.from(document.querySelectorAll<HTMLElement>('[data-dir-group]'))) {
      const n = g.querySelectorAll('[data-dir-card]:not([hidden])').length;
      g.hidden = n === 0;
      const badge = g.querySelector<HTMLElement>('[data-dir-count]');
      if (badge) badge.textContent = `${n} مكان`;
    }
    setShown(needle ? count : null);
  }, [q]);
  return (
    <div className="search" role="search" style={{ margin: '12px 0' }}>
      <label className="sr-only" htmlFor="dir-q">
        ابحث في الأماكن
      </label>
      <input
        id="dir-q"
        type="search"
        value={q}
        autoComplete="off"
        placeholder="ابحث باسم المكان أو الدكتور أو التخصص أو القرية"
        onChange={(e) => setQ(e.target.value)}
      />
      {shown !== null && (
        <p className="note" aria-live="polite">
          {shown ? `${shown} نتيجة` : 'لا توجد نتائج. جرّب كلمة أخرى.'}
        </p>
      )}
    </div>
  );
}
