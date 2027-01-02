'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../../_lib/api-client';
import { serverErrorText } from '../../_lib/server-error';
import { arabicDateTime } from '../../_lib/digits';
import SiteHeader from '../../_components/SiteHeader';

/**
 * «طلبات الصيدلية»: the pharmacy's own queue — the orders patients sent from the pharmacy's catalogue, and the one
 * move on each. Nothing from a clinic's screens is here: an order is a name, a phone, the items and where it stands.
 */

const api = apiClient();

type Order = {
  id: string;
  patientName: string;
  patientPhone: string;
  note: string | null;
  status: string;
  totalPrice: string | null;
  currency: string;
  createdAt: string;
  items: { id: string; nameAr: string; price: string | null; quantity: number }[];
};

const STATUS_AR: Record<string, string> = {
  REQUESTED: 'طلب جديد',
  PREPARING: 'بيتجهز',
  READY: 'جاهز',
  DELIVERED: 'اتسلم',
  CANCELLED: 'اتلغى',
};

const NEXT: Record<string, { to: string; label: string }[]> = {
  REQUESTED: [
    { to: 'PREPARING', label: 'ابدأ التحضير' },
    { to: 'READY', label: 'جاهز' },
    { to: 'CANCELLED', label: 'الغِ' },
  ],
  PREPARING: [
    { to: 'READY', label: 'جاهز' },
    { to: 'CANCELLED', label: 'الغِ' },
  ],
  READY: [
    { to: 'DELIVERED', label: 'اتسلم' },
    { to: 'CANCELLED', label: 'الغِ' },
  ],
  DELIVERED: [],
  CANCELLED: [],
};

export default function PharmacyOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [pharmacyName, setPharmacyName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    const r = await api('/pharmacy/orders');
    setBusy(false);
    if (!r.ok) {
      setErr(r.status === 403 ? 'الصفحة دي للصيدليات بس.' : serverErrorText(r.data));
      return;
    }
    const data = r.data as { pharmacyName: string; orders: Order[] };
    setPharmacyName(data.pharmacyName);
    setOrders(data.orders);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const move = async (orderId: string, status: string) => {
    setBusy(true);
    const r = await api(`/pharmacy/orders/${orderId}`, 'PATCH', { status });
    setBusy(false);
    if (!r.ok) {
      setErr(serverErrorText(r.data));
      return;
    }
    await load();
  };

  return (
    <>
      <SiteHeader />
      <main className="wrap" style={{ paddingBlock: 24 }}>
        <h1>طلبات الصيدلية</h1>
        {pharmacyName && <p className="note">{pharmacyName}</p>}
        {err && (
          <p className="err" role="alert">
            {err}
          </p>
        )}
        {!busy && !err && orders.length === 0 && <p className="note">مفيش طلبات لسه.</p>}
        <ul>
          {orders.map((order) => (
            <li key={order.id} style={{ marginBottom: 16 }}>
              <p>
                <strong>{order.patientName}</strong> · <span dir="ltr">{order.patientPhone}</span> ·{' '}
                <span>{STATUS_AR[order.status] ?? order.status}</span>
              </p>
              <p className="note">{arabicDateTime(order.createdAt)}</p>
              <ul>
                {order.items.map((item) => (
                  <li key={item.id}>
                    {item.nameAr} × {item.quantity}
                    {item.price ? ` · ${item.price} ${order.currency}` : ''}
                  </li>
                ))}
              </ul>
              {order.note && <p className="note">{order.note}</p>}
              {order.totalPrice && (
                <p>
                  الإجمالي: {order.totalPrice} {order.currency}
                </p>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {(NEXT[order.status] ?? []).map((step) => (
                  <button
                    key={step.to}
                    type="button"
                    className="btn btn-accent"
                    disabled={busy}
                    onClick={() => void move(order.id, step.to)}
                  >
                    {step.label}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
