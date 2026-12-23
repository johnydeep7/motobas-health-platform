'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { errOf } from '../shared';
import { api } from '../shared';
import type { Json, Listing } from '../types';

/**
 * «المتميزين»: who appears in the strip at the top of the home page, and in what order.
 *
 * A place is in the strip only because he put it there. It carries «مميز» on its face, and the footer's ranking note
 * says the same in words, so nothing looks paid that is not. The order is `featuredRank` — 1 is first — and it is
 * written one place at a time, so the strip never shows a half-moved list.
 */
export function FeaturedTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [listings, setListings] = useState<Listing[]>([]);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    const r = await api('/manage/directory-listings');
    if (r.ok) setListings((r.data as { items: Listing[] }).items);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const featured = useMemo(
    () =>
      listings
        .filter((l) => l.isFeatured)
        .sort((a, b) => (a.featuredRank ?? 500) - (b.featuredRank ?? 500) || a.nameAr.localeCompare(b.nameAr, 'ar')),
    [listings],
  );
  const matches = useMemo(() => {
    const q = query.trim();
    if (!q) return [];
    return listings
      .filter((l) => !l.isFeatured && (l.nameAr.includes(q) || l.specialtyAr.includes(q) || l.villageNameAr.includes(q)))
      .slice(0, 12);
  }, [listings, query]);

  const patch = async (id: string, body: Record<string, unknown>, okMessage: string) => {
    const r = await api(`/manage/directory-listings/${id}`, 'PATCH', { ...body, reason: 'ترتيب المتميزين من لوحة التحكم' });
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    setMsg(okMessage);
    void load();
  };

  /** One step up or down: both neighbours are renumbered, so the strip reads exactly as he arranged it. */
  const move = (index: number, by: -1 | 1) => {
    const to = index + by;
    if (to < 0 || to >= featured.length) return;
    const a = featured[index];
    const b = featured[to];
    void patch(a.id, { featuredRank: to + 1 }, 'اتغيّر الترتيب.');
    void patch(b.id, { featuredRank: index + 1 }, 'اتغيّر الترتيب.');
  };

  return (
    <>
      <h2>المتميزين</h2>
      <p style={{ fontSize: 13, color: '#4a5b68' }}>
        اللي هنا بيظهر في شريط «المتميزين» في أول الصفحة الرئيسية، بنفس الترتيب، وكل واحد فيهم مكتوب عليه «مميز».
      </p>
      <div className="manage-panel" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <input
          aria-label="ابحث عن مكان"
          placeholder="اسم المكان أو التخصص أو القرية"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          style={{ padding: 8, minWidth: 260 }}
        />
      </div>
      {matches.length > 0 && (
        <div className="results-list">
          {matches.map((l) => (
            <article className="result-card" key={l.id}>
              <h2>
                {l.nameAr}{' '}
                <span className="result-type">
                  {l.specialtyAr} · {l.villageNameAr}
                </span>
              </h2>
              <div className="result-meta">
                <button
                  type="button"
                  onClick={() => patch(l.id, { isFeatured: true, featuredRank: featured.length + 1 }, 'اتضاف للمتميزين.')}
                >
                  أضف للمتميزين
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {featured.length === 0 ? (
        <p className="note">مفيش أماكن في المتميزين دلوقتي. ابحث فوق واضغط «أضف للمتميزين».</p>
      ) : (
        <div className="results-list">
          {featured.map((l, index) => (
            <article className="result-card" key={l.id}>
              <h2>
                {index + 1}. {l.nameAr}{' '}
                <span className="result-type">
                  {l.specialtyAr} · {l.villageNameAr}
                </span>
              </h2>
              <div className="result-meta">
                <span style={{ display: 'inline-flex', gap: 4 }}>
                  <button type="button" aria-label={`رفع ${l.nameAr}`} disabled={index === 0} onClick={() => move(index, -1)}>
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`تنزيل ${l.nameAr}`}
                    disabled={index === featured.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    ↓
                  </button>
                </span>
                <button type="button" onClick={() => patch(l.id, { isFeatured: false, featuredRank: null }, 'اتشال من المتميزين.')}>
                  شيله من المتميزين
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
