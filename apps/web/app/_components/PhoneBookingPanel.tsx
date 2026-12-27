'use client';

import { useCallback, useEffect, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';
import DatePicker from './DatePicker';
import { doctorName } from '../_lib/names';
import { serverErrorText } from '../_lib/server-error';

type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;
type Svc = { id: string; name: string; doctor: string | null; bookingMode: string; isActive: boolean };
type Slot = { id: string; startsAt: string; capacity: number; bookedCount: number; status: string };
const timeOnly = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });
const todayCairo = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());

/** Reception: book a patient who phoned or walked in. Same slots as the public site, no phone code. */
export default function PhoneBookingPanel({
  call,
  organizationId,
  branchId,
  onDone,
}: {
  call: Call;
  organizationId: string;
  branchId: string;
  onDone: () => void;
}) {
  const [svcs, setSvcs] = useState<Svc[]>([]);
  const [sid, setSid] = useState('');
  const [date, setDate] = useState(todayCairo());
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slot, setSlot] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState<{ ref: string; token: string } | null>(null);
  // The patient on the phone never sees the booking page, so the person taking the booking records their agreement.
  const [attested, setAttested] = useState(false);
  const base = `/organizations/${organizationId}/branches/${branchId}`;
  const loadServices = useCallback(
    async (signal: AbortSignal) => {
      const r = await call(`${base}/services`, 'GET', undefined, signal);
      if (signal.aborted || !r.ok) return;
      const l = (r.data as Svc[]).filter((s) => s.bookingMode === 'DIRECT' && s.isActive);
      setSvcs(l);
      if (l[0]) setSid(l[0].id);
    },
    [call, base],
  );
  useCancelledRead(loadServices);
  const loadSlots = useCallback(
    async (signal: AbortSignal) => {
      const r = await call(`${base}/services/${sid}/schedule/slots?from=${date}&to=${date}`, 'GET', undefined, signal);
      if (signal.aborted) return;
      setSlots(
        r.ok
          ? (r.data as Slot[]).filter((x) => x.status === 'OPEN' && x.bookedCount < x.capacity && new Date(x.startsAt) > new Date())
          : [],
      );
    },
    [call, base, sid, date],
  );
  // A day with no service or no date has nothing to read: the list is emptied instead of asking for it.
  useEffect(() => {
    setSlot('');
    if (!sid || !date) setSlots([]);
  }, [sid, date]);
  useCancelledRead(sid && date ? loadSlots : async () => undefined);

  async function submit() {
    setMsg('');
    const p = phone.replace(/[\s-]/g, '');
    if (name.trim().length < 2) {
      setMsg('اكتب اسم المريض.');
      return;
    }
    if (!/^\+?[0-9]{8,15}$/.test(p)) {
      setMsg('اكتب رقم موبايل صحيح.');
      return;
    }
    if (!slot) {
      setMsg('اختار ميعاد.');
      return;
    }
    if (!attested) {
      setMsg('لازم تأكد إن المريض وافق على تسجيل بياناته قبل الحجز.');
      return;
    }
    const key = `phone-${crypto.randomUUID()}`;
    const r = await call(`/bookings${base}/phone-booking`, 'POST', {
      branchServiceId: sid,
      slotId: slot,
      patientName: name.trim(),
      patientPhone: p,
      idempotencyKey: key,
      consentAttested: attested,
    });
    if (r.ok) {
      const d = r.data as { publicReference: string; manageToken?: string };
      setDone({ ref: d.publicReference, token: d.manageToken ?? '' });
      setName('');
      setPhone('');
      setAttested(false);
      onDone();
    } else if ((r.data as { code?: string })?.code === 'CONSENT_REQUIRED') setMsg('لازم تأكد إن المريض وافق على تسجيل بياناته قبل الحجز.');
    else
      setMsg(
        serverErrorText(
          r.data,
          r.status === 409
            ? 'الميعاد ده اتحجز، أو المريض عنده حجوزات كتير. اختار ميعاد تاني.'
            : r.status === 429
              ? 'محاولات كتير. استنى شوية.'
              : 'مقدرناش الحجز. راجع البيانات.',
        ),
      );
  }

  return (
    <div className="manage-message">
      <h2>حجز تليفون / حضور مباشر</h2>
      {!svcs.length ? (
        <p>مفيش خدمات بحجز مباشر في الفرع ده.</p>
      ) : (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select aria-label="الخدمة" value={sid} onChange={(e) => setSid(e.target.value)}>
            {svcs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.doctor ? ` - د. ${doctorName(s.doctor)}` : ''}
              </option>
            ))}
          </select>
          <DatePicker ariaLabel="اليوم" value={date} onChange={setDate} />
          {slots.length ? (
            slots.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={slot === s.id}
                style={{ fontWeight: slot === s.id ? 700 : 400 }}
                onClick={() => setSlot(s.id)}
              >
                {timeOnly.format(new Date(s.startsAt))}
              </button>
            ))
          ) : (
            <span>مفيش مواعيد فاضية في اليوم ده.</span>
          )}
          <input aria-label="اسم المريض" placeholder="اسم المريض" value={name} onChange={(e) => setName(e.target.value)} />
          <input
            aria-label="موبايل المريض"
            placeholder="موبايل المريض"
            inputMode="tel"
            dir="ltr"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', flexBasis: '100%', fontWeight: 700 }}>
            <input
              type="checkbox"
              checked={attested}
              onChange={(e) => setAttested(e.target.checked)}
              style={{ width: 20, height: 20, minHeight: 0, marginTop: 2 }}
            />
            <span>أخذت موافقة المريض على تسجيل بياناته وإرسال تذكير له.</span>
          </label>
          <button type="button" disabled={!attested} onClick={() => void submit()}>
            تأكيد الحجز
          </button>
        </div>
      )}
      {msg && <p>{msg}</p>}
      {done && (
        <p>
          الحجز اتأكد. رقم الحجز: <strong dir="ltr">{done.ref}</strong>
          {done.token && (
            <>
              {' '}
              · رمز الإدارة للمريض: <strong dir="ltr">{done.token}</strong> (يظهر مرة واحدة)
            </>
          )}
        </p>
      )}
    </div>
  );
}
