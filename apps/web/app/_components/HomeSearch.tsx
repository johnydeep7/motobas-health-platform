'use client';

import { useEffect, useState } from 'react';
import { apiBase } from '../_lib/api-base';

type Place = { id: string; nameAr: string; specialtyAr: string; villageNameAr: string; verification: string };
type Service = { id: string; medicalService: { nameAr: string }; branch: { organization: { name: string } } };
const norm = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u064B-\u065F\u0670ـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .toLowerCase();

export default function HomeSearch({ directoryEnabled }: { directoryEnabled: boolean }) {
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!directoryEnabled) return;
    const controller = new AbortController();
    void fetch(`${apiBase}/directory/listings`, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const d = (await r.json()) as { bySpecialty?: Record<string, Place[]> };
        setPlaces(Object.values(d.bySpecialty ?? {}).flat());
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [directoryEnabled]);
  useEffect(() => {
    const controller = new AbortController();
    if (!query.trim()) {
      setServices([]);
      setBusy(false);
      setFailed(false);
      return;
    }
    setBusy(true);
    setFailed(false);
    const timer = setTimeout(() => {
      void fetch(`${apiBase}/directory/services?q=${encodeURIComponent(query.trim())}`, { signal: controller.signal, cache: 'no-store' })
        .then(async (r) => {
          if (!r.ok) throw new Error();
          const d = (await r.json()) as { items: Service[] };
          if (!controller.signal.aborted) setServices(d.items);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setServices([]);
            setFailed(true);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setBusy(false);
        });
    }, 120);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  const matches = query.trim()
    ? places.filter((p) => norm(`${p.nameAr} ${p.specialtyAr} ${p.villageNameAr}`).includes(norm(query.trim()))).slice(0, 5)
    : [];
  return (
    <div>
      <form className="search" action="/search" role="search">
        <label className="sr-only" htmlFor="q">
          اسم الطبيب أو التخصص أو الخدمة
        </label>
        <input
          id="q"
          name="q"
          autoComplete="off"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setServices([]);
          }}
          aria-controls="home-search-results"
          placeholder="اسم الطبيب أو التخصص أو الخدمة"
        />
        <button type="submit">بحث</button>
      </form>
      {query.trim() && (
        <section
          id="home-search-results"
          aria-label="نتائج البحث الفورية"
          aria-live="polite"
          style={{
            background: '#fff',
            color: '#183c3a',
            borderRadius: 16,
            marginTop: 8,
            padding: 16,
            textAlign: 'right',
            boxShadow: '0 5px 18px #003a3a20',
          }}
        >
          {busy && (
            <p role="status" style={{ margin: '0 0 8px' }}>
              بندور على الخدمات المتاحة للحجز...
            </p>
          )}
          {services.slice(0, 4).map((s) => (
            <p key={s.id} style={{ margin: '8px 0' }}>
              <a href={`/provider?id=${s.id}`} style={{ color: '#075c58', fontWeight: 700 }}>
                {s.medicalService.nameAr}
              </a>
              <br />
              <small>{s.branch.organization.name} · متاح للحجز</small>
            </p>
          ))}
          {matches.length > 0 && <p style={{ fontWeight: 700, margin: '12px 0 4px' }}>أماكن في الدليل</p>}
          {matches.map((p) => (
            <p key={p.id} style={{ margin: '8px 0' }}>
              <a href={`/directory/place/${p.id}`} style={{ color: '#075c58', fontWeight: 700 }}>
                {p.nameAr}
              </a>
              <br />
              <small>
                {p.specialtyAr} · {p.villageNameAr} · {p.verification === 'VERIFIED' ? 'موثّق' : 'لسه بيتأكد'}
              </small>
            </p>
          ))}
          {!busy && !services.length && !matches.length && (
            <p style={{ margin: '4px 0' }}>
              {failed ? 'مقدرناش نحمّل الخدمات. جرّب تاني.' : 'مفيش نتائج مطابقة. جرّب اسم أو تخصص أو قرية تانية.'}
            </p>
          )}
          {services.length > 4 && (
            <p>
              <a href={`/search?q=${encodeURIComponent(query.trim())}`} style={{ color: '#075c58' }}>
                كل الخدمات المتاحة للحجز
              </a>
            </p>
          )}
          {directoryEnabled && (
            <p style={{ marginBottom: 0 }}>
              <a href="/directory" style={{ color: '#075c58' }}>
                ميعادك
              </a>
            </p>
          )}
        </section>
      )}
    </div>
  );
}
