'use client';

import { useCallback, useEffect, useState } from 'react';
import { BOOKING_MODE_AR } from '../_lib/labels';
import { doctorName } from '../_lib/names';

type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;
type Svc = {
  id: string;
  name: string;
  doctor: string | null;
  bookingMode: string;
  durationMinutes: number | null;
  isActive: boolean;
  price: number | null;
};

/**
 * Clinic manager: add services and edit price, visit length and booking mode. New services wait for the platform admin
 * to switch them on.
 *
 * The default mode is «حجز مباشر», the same default a new facility is created with: the patient picks one of the
 * clinic's published times and the appointment is confirmed on the spot. «طلب حجز» stays available per service, and the
 * panel says what it costs before the manager saves it: the patient sees a day, never a time, and nothing is confirmed
 * until reception answers.
 */
/** What «طلب حجز» means for the patient, in the manager's words, wherever the mode can be chosen. */
export const REQUEST_MODE_WARNING =
  '«طلب حجز»: المريض مش هيشوف ميعاد. هيختار اليوم بس، والاستقبال لازم يأكد الميعاد. ولحد ما يتأكد، الحجز مش مؤكد.';

export default function ServicesPanel({ call, organizationId, branchId }: { call: Call; organizationId: string; branchId: string }) {
  const [list, setList] = useState<Svc[]>([]);
  const [msg, setMsg] = useState('');
  const [f, setF] = useState({ name: '', mode: 'DIRECT', duration: '30', price: '' });
  const [edit, setEdit] = useState<Record<string, { duration: string; price: string; mode: string }>>({});
  const base = `/organizations/${organizationId}/branches/${branchId}/services`;
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const r = await call(base, 'GET', undefined, signal);
      if (signal?.aborted) return;
      if (r.ok) setList(r.data as Svc[]);
      else setMsg('مقدرناش نحمّل الخدمات.');
    },
    [call, base],
  );
  // The desk moves between panels all day, so this one is unmounted often and its read can still be in flight.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function add() {
    setMsg('');
    const dur = Number(f.duration);
    const price = f.price.trim() === '' ? undefined : Number(f.price);
    if (f.name.trim().length < 2) {
      setMsg('اكتب اسم الخدمة.');
      return;
    }
    if (!Number.isInteger(dur) || dur < 5 || dur > 480) {
      setMsg('مدة الكشف بالدقايق من 5 لـ 480.');
      return;
    }
    if (price !== undefined && (!Number.isFinite(price) || price < 0)) {
      setMsg('السعر غير صحيح.');
      return;
    }
    const r = await call(base, 'POST', {
      serviceName: f.name.trim(),
      bookingMode: f.mode,
      durationMinutes: dur,
      ...(price === undefined ? {} : { price }),
    });
    if (r.ok) {
      setF({ name: '', mode: 'DIRECT', duration: '30', price: '' });
      setMsg('اتضافت. هتظهر للناس بعد ما الإدارة تفعّلها.');
      void load();
    } else setMsg('مقدرناش نضيف.');
  }
  async function save(s: Svc) {
    const e = edit[s.id];
    if (!e) return;
    setMsg('');
    const dur = Number(e.duration);
    const price = e.price.trim() === '' ? undefined : Number(e.price);
    if (!Number.isInteger(dur) || dur < 5 || dur > 480 || (price !== undefined && (!Number.isFinite(price) || price < 0))) {
      setMsg('راجع المدة والسعر.');
      return;
    }
    const r = await call(`${base}/${s.id}`, 'PATCH', {
      durationMinutes: dur,
      bookingMode: e.mode,
      ...(price === undefined ? {} : { price }),
    });
    setMsg(r.ok ? 'اتحفظ.' : 'مقدرناش نحفظ.');
    if (r.ok) {
      setEdit((c) => {
        const n = { ...c };
        delete n[s.id];
        return n;
      });
      void load();
    }
  }
  const val = (s: Svc) =>
    edit[s.id] ?? { duration: String(s.durationMinutes ?? ''), price: s.price === null ? '' : String(s.price), mode: s.bookingMode };
  const set = (s: Svc, k: 'duration' | 'price' | 'mode', v: string) => setEdit((c) => ({ ...c, [s.id]: { ...val(s), [k]: v } }));

  return (
    <div className="manage-message">
      <h2>الخدمات والأسعار</h2>
      {list.length ? (
        list.map((s) => (
          <div key={s.id} style={{ borderBottom: '1px solid #ddd', padding: '8px 0' }}>
            <strong>{s.name}</strong>
            {s.doctor ? ` - د. ${doctorName(s.doctor)}` : ''} <span>({s.isActive ? 'مفعّلة' : 'مستنية تفعيل الإدارة'})</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <select aria-label={`نوع الحجز ${s.name}`} value={val(s).mode} onChange={(e) => set(s, 'mode', e.target.value)}>
                {Object.entries(BOOKING_MODE_AR).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <label>
                المدة (دقيقة){' '}
                <input
                  aria-label={`المدة ${s.name}`}
                  inputMode="numeric"
                  size={4}
                  value={val(s).duration}
                  onChange={(e) => set(s, 'duration', e.target.value)}
                />
              </label>
              <label>
                السعر (جنيه){' '}
                <input
                  aria-label={`السعر ${s.name}`}
                  inputMode="decimal"
                  size={6}
                  value={val(s).price}
                  onChange={(e) => set(s, 'price', e.target.value)}
                />
              </label>
              {edit[s.id] && (
                <button type="button" onClick={() => void save(s)}>
                  حفظ
                </button>
              )}
            </div>
            {val(s).mode === 'REQUEST' && (
              <p className="mode-warning" data-request-warning={s.id}>
                {REQUEST_MODE_WARNING}
              </p>
            )}
          </div>
        ))
      ) : (
        <p>مفيش خدمات لسه. ضيف أول خدمة تحت.</p>
      )}
      <h3>إضافة خدمة</h3>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          aria-label="اسم الخدمة"
          placeholder="مثلا: كشف باطنة"
          value={f.name}
          onChange={(e) => setF({ ...f, name: e.target.value })}
        />
        <select aria-label="نوع الحجز" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>
          {Object.entries(BOOKING_MODE_AR).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <label>
          المدة{' '}
          <input
            aria-label="مدة الكشف بالدقايق"
            inputMode="numeric"
            size={4}
            value={f.duration}
            onChange={(e) => setF({ ...f, duration: e.target.value })}
          />
        </label>
        <label>
          السعر{' '}
          <input
            aria-label="سعر الكشف"
            inputMode="decimal"
            size={6}
            value={f.price}
            onChange={(e) => setF({ ...f, price: e.target.value })}
          />
        </label>
        <button type="button" onClick={() => void add()}>
          إضافة
        </button>
      </div>
      {f.mode === 'REQUEST' && (
        <p className="mode-warning" data-request-warning="new">
          {REQUEST_MODE_WARNING}
        </p>
      )}
      {msg && <p>{msg}</p>}
    </div>
  );
}
