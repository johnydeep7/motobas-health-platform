'use client';

import { useCallback, useEffect, useState } from 'react';
import { errOf } from '../shared';
import { api } from '../shared';
import type { Json, Payment } from '../types';
import { formatPrice } from '../../../_lib/facility';

export function PaymentsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<Payment[]>([]);
  const [status, setStatus] = useState('');
  const [days, setDays] = useState('30');
  const load = useCallback(async () => {
    const r = await api(`/manage/payments?days=${days}${status ? `&status=${status}` : ''}`);
    if (r.ok) setItems((r.data as { payments: Payment[] }).payments);
    else setMsg(errOf(r.data as Json));
  }, [days, status, setMsg]);
  useEffect(() => {
    void load();
  }, [load]);
  const fmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
  const total = items.filter((p) => p.status === 'PAID').reduce((a, p) => a + p.amountCents, 0) / 100;
  return (
    <>
      <h2>المدفوعات والفواتير ({items.length})</h2>
      <p className="report-line">إجمالي المدفوع في الفترة: {formatPrice(total, 'EGP')}.</p>
      <div className="manage-panel" style={{ display: 'flex', gap: 6 }}>
        <select aria-label="الحالة" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">كل الحالات</option>
          <option value="PENDING">معلق</option>
          <option value="PAID">مدفوع</option>
          <option value="FAILED">فشل</option>
          <option value="EXPIRED">منتهي</option>
          <option value="REFUND_DUE">مستحق رد</option>
          <option value="REFUNDED">اترد</option>
        </select>
        <select aria-label="الفترة" value={days} onChange={(e) => setDays(e.target.value)}>
          <option value="7">آخر 7 أيام</option>
          <option value="30">آخر 30 يوم</option>
          <option value="90">آخر 90 يوم</option>
        </select>
      </div>
      <div className="results-list">
        {items.length ? (
          items.map((p) => (
            <article className="result-card" key={p.id}>
              <h2>
                {p.organizationName} - {p.branchName}{' '}
                <span className="result-type">{p.status === 'PAID' ? 'مدفوع' : p.status === 'PENDING' ? 'معلق' : p.status}</span>
              </h2>
              <p>
                {p.serviceName} · {formatPrice(p.amountCents / 100, p.currency)} · حجز {p.bookingReference} ·{' '}
                {p.destination === 'PLATFORM' ? 'على حساب المنصة' : 'على حساب العيادة'}
              </p>
              <p>
                {fmt.format(new Date(p.createdAt))}
                {p.paidAt ? ` · اتدفع ${fmt.format(new Date(p.paidAt))}` : ''}
              </p>
            </article>
          ))
        ) : (
          <div className="empty-state">
            <p>مفيش مدفوعات في الفترة دي.</p>
            <p className="note">
              الدفع الأونلاين شغال تجريبيا لحد ما حساب Paymob الحقيقي يتفعل، فلما يشتغل هتلاقي المدفوعات والفواتير هنا.
            </p>
          </div>
        )}
      </div>
    </>
  );
}
