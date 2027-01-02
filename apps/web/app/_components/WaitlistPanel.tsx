'use client';

import { useCallback, useEffect, useState } from 'react';
import { phoneTel, whatsappTo } from '../_lib/clinic';
import { BOOKING_STATUS_AR } from '../_lib/labels';

/**
 * «قايمة الانتظار» في لوحة الاستقبال: who is waiting, for which day, and what was offered to whom.
 *
 * Reception lives on this screen all day, and a patient walking in saying «أنا مسجل في قايمة الانتظار» should be answered
 * here without opening anything else. A time that was offered and is still held shows its clock, and «خد الميعاد للمريض»
 * is the same answer the patient gives from their link — for the ones who answer on the phone instead of the browser.
 */
type Row = {
  id: string;
  dayKey: string;
  patientName: string;
  patientPhone: string;
  status: string;
  createdAt: string;
  offeredAt: string | null;
  offer: { id: string; expiresAt: string; startsAt: string } | null;
  doctorName: string | null;
  serviceName: string;
  branchName: string;
};

const statusAr: Record<string, string> = {
  WAITING: 'مستني',
  OFFERED: 'اتعرض عليه',
  CLAIMED: 'خد الميعاد',
  EXPIRED: 'فاتت المدة',
  CANCELLED: 'شال نفسه',
};

const timeOnly = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });

export default function WaitlistPanel({
  call,
  organizationId,
  branchId,
  onChanged,
}: {
  call: (path: string, method?: string, body?: unknown, signal?: AbortSignal) => Promise<{ ok: boolean; data: Record<string, unknown> }>;
  organizationId: string;
  branchId: string;
  onChanged?: () => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [showClosed, setShowClosed] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const base = `/bookings/organizations/${organizationId}/branches/${branchId}/waitlist`;

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const res = await call(`${base}${showClosed ? '?all=1' : ''}`, 'GET', undefined, signal);
      // The screen may have closed while the answer was on its way: a cancelled read writes nothing.
      if (signal?.aborted || !res.ok) return;
      setRows((res.data.items as Row[]) ?? []);
    },
    [call, base, showClosed],
  );

  // Reception moves between panels all day, so this one is unmounted often and its read can still be in flight. The
  // request is cancelled with the screen instead of landing on a component that is no longer there.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const claim = async (offerId: string) => {
    setBusy(offerId);
    setMessage('');
    const res = await call(`${base}/${offerId}/claim`, 'POST', {});
    setBusy('');
    if (!res.ok) {
      const code = (res.data as { code?: string }).code;
      setMessage(code === 'WAITLIST_OFFER_CLOSED' ? 'الميعاد ده خلص وقته قبل ما نلحق نحجزه.' : 'مقدرناش نحجز الميعاد. جرّب تاني.');
      await load();
      return;
    }
    const data = res.data as { publicReference?: string };
    setMessage(data.publicReference ? `اتحجز للمريض برقم ${data.publicReference} — لسه محتاج تأكيد زي أي طلب.` : 'اتحجز للمريض.');
    await load();
    onChanged?.();
  };

  return (
    <section className="staff-panel" aria-labelledby="wl-panel-h" data-staff-waitlist>
      <h2 id="wl-panel-h">قايمة الانتظار</h2>
      <p className="hint">
        اللي سجلوا إنهم عايزين أقرب ميعاد. أول ما حجز يتلغي، أول واحد في الدور بيوصله إشعار على المتصفح، والميعاد بيتثبت له لمدة قصيرة. لو
        المريض رد على التليفون بدل المتصفح، احجزهوله من هنا.
      </p>
      <label className="consent-agree" htmlFor="wl-show-closed">
        <input id="wl-show-closed" type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
        اعرض كمان اللي خلص واللي شال نفسه
      </label>
      {message ? (
        <p className="manage-message" role="status">
          {message}
        </p>
      ) : null}
      {rows.length === 0 ? (
        <p className="manage-message">مفيش حد في القايمة دلوقتي.</p>
      ) : (
        <ul className="staff-list">
          {rows.map((row) => {
            // Read once: a reload can replace the row while a click is on its way, and the two reads in the button below
            // have to be the same offer.
            const offer = row.offer;
            return (
              <li key={row.id} className="staff-row" data-waitlist-row>
                <div>
                  <strong>{row.patientName}</strong> · {row.serviceName}
                  {row.doctorName ? ` · ${row.doctorName}` : ''} · يوم {row.dayKey}
                  <br />
                  <span className="hint">
                    {statusAr[row.status] ?? row.status}
                    {offer
                      ? ` · الميعاد ${timeOnly.format(new Date(offer.startsAt))} محجوز له لحد ${timeOnly.format(new Date(offer.expiresAt))}`
                      : ''}
                  </span>
                </div>
                <div className="staff-row-actions">
                  <a href={`tel:${phoneTel(row.patientPhone)}`} dir="ltr">
                    {row.patientPhone}
                  </a>{' '}
                  <a
                    href={whatsappTo(
                      row.patientPhone,
                      `مرحبًا ${row.patientName}، في ميعاد فتح في ${row.branchName} يوم ${row.dayKey}. لو تحبه كلمنا.`,
                    )}
                    target="_blank"
                    rel="noreferrer"
                  >
                    واتساب
                  </a>
                  {offer ? (
                    <button type="button" className="chip" disabled={busy === offer.id} onClick={() => void claim(offer.id)}>
                      {busy === offer.id ? 'بنحجز…' : 'خد الميعاد للمريض'}
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="hint">حالة الحجز بعد ما ياخده: {BOOKING_STATUS_AR.PENDING ?? 'طلب جديد'} — بيتأكد من شاشة اليوم زي أي طلب.</p>
    </section>
  );
}
