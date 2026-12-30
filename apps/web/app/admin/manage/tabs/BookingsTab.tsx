'use client';

import { useCallback, useEffect, useState } from 'react';
import { BOOKING_STATUS, BOOKING_SOURCE } from '../labels';
import { DeleteBtn, ReasonBtn, errOf } from '../shared';
import { api } from '../shared';
import type { Json, Org, AdminBooking } from '../types';
import { formatPrice } from '../../../_lib/facility';
import DateRangePicker from '../../../_components/DateRangePicker';
import { arabicDigits } from '../../../_lib/digits';

/** What one row is worth, or null when the booking carries no price at all. */
function amountOf(b: AdminBooking): number | null {
  if (b.payment) return b.payment.amountCents / 100;
  const price = b.price === null || b.price === '' ? null : Number(b.price);
  return price === null || Number.isNaN(price) ? null : price;
}

export function BookingsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const EMPTY = { search: '', status: '', organizationId: '', from: '', to: '' };
  const [items, setItems] = useState<AdminBooking[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v) p.set(k, v);
    const r = await api(`/manage/bookings?${p.toString()}`);
    if (r.ok) {
      setItems((r.data as { bookings: AdminBooking[] }).bookings);
      setLoaded(true);
    } else setMsg(errOf(r.data as Json));
  }, [filters, setMsg]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    void (async () => {
      const r = await api('/manage/organizations');
      if (r.ok) setOrgs(r.data as Org[]);
    })();
  }, []);
  const fmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
  const set = (k: keyof typeof EMPTY, v: string) => setFilters((f) => ({ ...f, [k]: v }));
  const filtered = Object.values(filters).some(Boolean);
  // The total is the sum of the amounts actually printed in the rows, so the number under the
  // table always matches the column above it.
  const amounts = items.map(amountOf).filter((n): n is number => n !== null);
  const total = amounts.reduce((sum, n) => sum + n, 0);
  const unpriced = items.length - amounts.length;
  const currency = items.find((b) => b.currency)?.currency ?? 'EGP';
  return (
    <>
      <h2>الحجوزات ({items.length})</h2>
      <p>كل الحجوزات على المنصة من كل العيادات. الإلغاء بيرجّع الميعاد متاح تاني للمرضى، والحذف بيشيل الحجز خلاص بعد ما يتلغي.</p>
      <div className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          aria-label="بحث في الحجوزات"
          placeholder="رقم الحجز أو اسم/تليفون المريض أو الخدمة أو العيادة"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ padding: 6, minWidth: 240 }}
        />
        <button type="button" onClick={() => set('search', search.trim())}>
          بحث
        </button>
        <select aria-label="حالة الحجز" value={filters.status} onChange={(e) => set('status', e.target.value)}>
          <option value="">كل الحالات</option>
          {Object.entries(BOOKING_STATUS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select aria-label="عيادة الحجز" value={filters.organizationId} onChange={(e) => set('organizationId', e.target.value)}>
          <option value="">كل العيادات</option>
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <DateRangePicker
          label="المدة"
          from={filters.from}
          to={filters.to}
          onChange={(from, to) => setFilters((f) => ({ ...f, from, to }))}
        />
        {filtered && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setFilters(EMPTY);
            }}
          >
            مسح الفلاتر
          </button>
        )}
      </div>
      {!loaded ? (
        <div className="table-scroll table-cards-wrap">
          <table className="bookings-table table-cards" aria-busy="true">
            <thead>
              <tr>
                <th>المريض</th>
                <th>العيادة</th>
                <th>الخدمة</th>
                <th>الميعاد</th>
                <th>الحالة</th>
                <th className="num">المبلغ</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {/* Seven cells, not one wide one: the loading table has to have the shape of the loaded one, so the
                  header, the column widths and the row height stay put when the rows arrive. */}
              {[0, 1, 2, 3].map((i) => (
                <tr key={i} className="skeleton-row">
                  <td>
                    <span className="skeleton-line is-mid" />
                  </td>
                  <td>
                    <span className="skeleton-line is-short" />
                  </td>
                  <td>
                    <span className="skeleton-line is-mid" />
                  </td>
                  <td>
                    <span className="skeleton-line" />
                  </td>
                  <td>
                    <span className="skeleton-line is-short" />
                  </td>
                  <td className="num">
                    <span className="skeleton-line is-short" />
                  </td>
                  <td>
                    <span className="skeleton-line is-mid" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : items.length ? (
        <div className="table-scroll table-cards-wrap">
          <table className="bookings-table table-cards">
            <thead>
              <tr>
                <th>المريض</th>
                <th>العيادة</th>
                <th>الخدمة</th>
                <th>الميعاد</th>
                <th>الحالة</th>
                <th className="num">المبلغ</th>
                <th>إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {items.map((b) => {
                const at = b.confirmedStartAt ?? b.preferredStartAt;
                const canCancel = b.status === 'PENDING' || b.status === 'CONFIRMED';
                const amount = amountOf(b);
                return (
                  <tr key={b.id}>
                    <td data-card-title>
                      <strong>{b.patientNameSnapshot}</strong>
                      <div className="cell-sub" dir="ltr">
                        {b.patientPhoneSnapshot}
                      </div>
                      <div className="cell-sub" dir="ltr">
                        {b.publicReference}
                      </div>
                    </td>
                    <td data-label="العيادة">
                      {b.clinic.name}
                      <div className="cell-sub">{b.branch.name}</div>
                    </td>
                    <td data-label="الخدمة">
                      {b.service}
                      {/* The API sends the doctor's display name already titled («د. مني حسن سعد»), so the cell adds the
                          title only when it is not there: it printed «د. د. مني حسن سعد» in the bookings table. */}
                      {b.doctor ? <div className="cell-sub">{/^د\.?\s/.test(b.doctor) ? b.doctor : `د. ${b.doctor}`}</div> : null}
                      {b.operationalNote ? <div className="cell-sub">ملاحظة: {b.operationalNote}</div> : null}
                    </td>
                    <td data-label="الميعاد">
                      {at ? fmt.format(new Date(at)) : 'من غير ميعاد محدد'}
                      <div className="cell-sub">
                        {b.mode === 'DIRECT' ? 'ميعاد محدد' : 'طلب ميعاد'} · {BOOKING_SOURCE[b.source] ?? 'غير معروف'}
                      </div>
                    </td>
                    <td data-label="الحالة">
                      <span className={`status-pill is-${b.status.toLowerCase()}`}>{BOOKING_STATUS[b.status] ?? 'حالة غير معروفة'}</span>
                      {b.payment ? (
                        <div className="cell-sub">
                          {b.payment.status === 'PAID' ? 'مدفوع' : b.payment.status === 'PENDING' ? 'دفع معلق' : b.payment.status}
                        </div>
                      ) : null}
                      {b.cancellationReason ? <div className="cell-sub">سبب الإلغاء: {b.cancellationReason}</div> : null}
                    </td>
                    <td className="num" data-label="المبلغ">
                      {amount === null ? '—' : formatPrice(amount, b.payment?.currency ?? b.currency)}
                    </td>
                    <td data-label="إجراءات">
                      <div className="row-actions">
                        <ConsentView bookingId={b.id} />
                        {canCancel && (
                          <ReasonBtn
                            label="إلغاء الحجز"
                            danger
                            onRun={async (reason) => {
                              const r = await api(`/manage/bookings/${b.id}/cancel`, 'POST', { reason });
                              if (!r.ok) return errOf(r.data as Json);
                              setMsg('اتلغى الحجز ورجع الميعاد متاح.');
                              void load();
                              return '';
                            }}
                          />
                        )}
                        <DeleteBtn
                          name={b.publicReference}
                          // The row shows both, so either one is a fair answer to «اكتب للتأكيد». Typing the patient's
                          // name used to fail with «الاسم غير مطابق» however carefully it was copied from the row.
                          accepts={[b.patientNameSnapshot]}
                          onDelete={async (reason) => {
                            const r = await api(`/manage/bookings/${b.id}`, 'DELETE', { reason, confirmName: b.publicReference });
                            if (!r.ok) return errOf(r.data as Json);
                            setMsg('اتحذف الحجز.');
                            void load();
                            return '';
                          }}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>
                  المجموع ({arabicDigits(String(items.length))} حجز)
                  {unpriced ? <div className="cell-sub">{arabicDigits(String(unpriced))} حجز من غير سعر مسجّل</div> : null}
                </td>
                <td className="num">{formatPrice(total, currency)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div className="empty-state">
          <p>مفيش حجوزات مطابقة للفلاتر دي.</p>
        </div>
      )}
    </>
  );
}

export function ConsentView({ bookingId }: { bookingId: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{
    consent: { version: string; textAr: string; channel: string; acceptedAt: string; attestedBy: { displayName: string } | null } | null;
  } | null>(null);
  const [err, setErr] = useState('');
  const fmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
  async function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    if (data || err) return;
    const r = await api(`/manage/bookings/${bookingId}/consent`);
    if (r.ok) setData(r.data as typeof data);
    else setErr(errOf(r.data as Json));
  }
  return (
    <div>
      <button type="button" onClick={() => void toggle()}>
        موافقة المريض
      </button>
      {open &&
        (err ? (
          <p>{err}</p>
        ) : !data ? (
          <p>جاري التحميل...</p>
        ) : !data.consent ? (
          <p>مفيش موافقة مسجّلة على الحجز ده (حجز قديم أو اتاخد قبل ما نسجّل الموافقة).</p>
        ) : (
          <>
            <p>
              النسخة {data.consent.version} ·{' '}
              {data.consent.channel === 'PHONE'
                ? `تليفون${data.consent.attestedBy ? ` (${data.consent.attestedBy.displayName})` : ''}`
                : 'الموقع'}{' '}
              · {fmt.format(new Date(data.consent.acceptedAt))}
            </p>
            <pre
              style={{
                whiteSpace: 'pre-wrap',
                font: 'inherit',
                background: '#f7faf9',
                border: '1px solid var(--line)',
                borderRadius: 10,
                padding: 12,
              }}
            >
              {data.consent.textAr}
            </pre>
          </>
        ))}
    </div>
  );
}
