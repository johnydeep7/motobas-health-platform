'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { formatPrice, PRICE_UNVERIFIED_TAG_AR } from '../_lib/facility';

type Overview = {
  providerMode: string;
  destination: 'CLINIC' | 'PLATFORM';
  platformAccountAvailable: boolean;
  configured: boolean;
  canTakeOnline: boolean;
  account: { publicKeyHint: string; integrationIds: Array<number | string>; updatedAt: string } | null;
  services: Array<{
    id: string;
    branchId: string;
    branch: string;
    name: string;
    price: string | number | null;
    priceVerified: boolean;
    acceptsOnlinePayment: boolean;
  }>;
};
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

/** Clinic owner: connect the clinic's own Paymob account and choose which services take online payment. Secrets are sent once and never shown again. */
export default function PaymentsPanel({ call, organizationId }: { call: Call; organizationId: string }) {
  const [o, setO] = useState<Overview | null>(null);
  const [msg, setMsg] = useState('');
  const [f, setF] = useState({ publicKey: '', secretKey: '', hmacSecret: '', integrationIds: '' });
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const r = await call(`/payments/organizations/${organizationId}/overview`, 'GET', undefined, signal);
      if (signal?.aborted) return;
      if (r.ok) setO(r.data as Overview);
      else setMsg('مقدرناش نحمّل إعدادات الدفع.');
    },
    [call, organizationId],
  );
  // The panel is dropped as the desk moves between sections: its read goes with it.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setMsg('');
    const ids = f.integrationIds
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => (/^\d+$/.test(x) ? Number(x) : x));
    const r = await call(`/payments/organizations/${organizationId}/account`, 'PUT', {
      publicKey: f.publicKey.trim(),
      secretKey: f.secretKey.trim(),
      hmacSecret: f.hmacSecret.trim(),
      integrationIds: ids,
    });
    if (r.ok) {
      setF({ publicKey: '', secretKey: '', hmacSecret: '', integrationIds: '' });
      setMsg('تم حفظ حساب الدفع. المفاتيح اتخزنت مشفرة ومش هتظهر تاني.');
      void load();
    } else setMsg(r.status === 400 ? 'الدفع مش متفعل على ميعاد، أو البيانات ناقصة.' : 'الحفظ فشل أو دورك مش بيسمح.');
  }
  async function removeAccount() {
    if (!window.confirm('حذف حساب الدفع؟ الدفع الأونلاين هيتوقف على كل خدمات العيادة.')) return;
    const r = await call(`/payments/organizations/${organizationId}/account`, 'DELETE');
    setMsg(r.ok ? 'تم الحذف.' : 'العملية فشلت.');
    void load();
  }
  async function toDestinationClinic() {
    const r = await call(`/payments/organizations/${organizationId}/destination`, 'PUT', { destination: 'CLINIC' });
    setMsg(r.ok ? 'الفلوس دلوقتي بتروح لحساب العيادة. فعّل الخدمات تاني.' : 'العملية فشلت.');
    void load();
  }
  async function toggle(sv: Overview['services'][number]) {
    const r = await call(`/bookings/organizations/${organizationId}/branches/${sv.branchId}/services/${sv.id}/online-payment`, 'POST', {
      enabled: !sv.acceptsOnlinePayment,
    });
    setMsg(r.ok ? '' : r.status === 400 ? 'لازم السعر يكون مؤكد قبل ما تفعّل الدفع الأونلاين.' : 'العملية فشلت.');
    void load();
  }
  if (!o)
    return (
      <section>
        <h2>الدفع الأونلاين</h2>
        {msg && <p className="manage-message">{msg}</p>}
      </section>
    );
  return (
    <section aria-label="الدفع الأونلاين" style={{ margin: '16px 0' }}>
      <h2>الدفع الأونلاين</h2>
      {msg && <p className="manage-message">{msg}</p>}
      {o.providerMode === 'none' && <p className="manage-message">الدفع الأونلاين مقفول على ميعاد. المرضى هيدفعوا كاش في العيادة.</p>}
      <p>
        الفلوس بتروح لـ: <strong>{o.destination === 'PLATFORM' ? 'حساب المنصة (الأدمن بيحول لك)' : 'حساب العيادة نفسها'}</strong>
      </p>
      {o.destination === 'PLATFORM' && (
        <button type="button" onClick={() => void toDestinationClinic()}>
          التحويل لحساب العيادة
        </button>
      )}
      {o.destination === 'CLINIC' && (
        <>
          <p>
            {o.account
              ? `حساب Paymob متربط (المفتاح العام ينتهي بـ ${o.account.publicKeyHint}). ممكن تستبدله بمفاتيح جديدة.`
              : 'لسه مفيش حساب دفع متربط.'}
          </p>
          <form className="manage-form" onSubmit={save} autoComplete="off">
            <label htmlFor="pk">المفتاح العام</label>
            <input
              id="pk"
              dir="ltr"
              value={f.publicKey}
              onChange={(e) => setF({ ...f, publicKey: e.target.value })}
              required
              minLength={8}
            />
            <label htmlFor="sk">المفتاح السري</label>
            <input
              id="sk"
              type="password"
              dir="ltr"
              value={f.secretKey}
              onChange={(e) => setF({ ...f, secretKey: e.target.value })}
              required
              minLength={8}
              autoComplete="new-password"
            />
            <label htmlFor="hm">مفتاح التوقيع (HMAC)</label>
            <input
              id="hm"
              type="password"
              dir="ltr"
              value={f.hmacSecret}
              onChange={(e) => setF({ ...f, hmacSecret: e.target.value })}
              required
              minLength={8}
              autoComplete="new-password"
            />
            <label htmlFor="ii">أرقام التكامل (بفاصلة)</label>
            <input id="ii" dir="ltr" value={f.integrationIds} onChange={(e) => setF({ ...f, integrationIds: e.target.value })} required />
            <button type="submit">حفظ حساب الدفع</button>
          </form>
          <p style={{ fontSize: 13 }}>
            رابط الإشعارات (ويب هوك) اللي تحطه في باي موب: <span dir="ltr">…/api/v1/payments/webhook/paymob/{organizationId}</span>
          </p>
          {o.account && (
            <button type="button" className="danger-button" onClick={() => void removeAccount()}>
              حذف حساب الدفع
            </button>
          )}
        </>
      )}
      <h3>الخدمات</h3>
      {o.services.length ? (
        o.services.map((sv) => (
          <article className="result-card" key={sv.id}>
            <h2>
              {sv.name} <span className="result-type">{sv.branch}</span>
            </h2>
            <p>
              {sv.price !== null
                ? `السعر ${formatPrice(sv.price, 'EGP')}${sv.priceVerified ? '' : ` · ${PRICE_UNVERIFIED_TAG_AR}`}`
                : 'مفيش سعر'}{' '}
              · {sv.acceptsOnlinePayment ? 'الدفع الأونلاين شغال' : 'كاش في العيادة بس'}
            </p>
            <button
              type="button"
              disabled={!sv.acceptsOnlinePayment && (!sv.priceVerified || !o.canTakeOnline)}
              onClick={() => void toggle(sv)}
            >
              {sv.acceptsOnlinePayment ? 'إيقاف الدفع الأونلاين' : 'تفعيل الدفع الأونلاين'}
            </button>
            {!sv.acceptsOnlinePayment && !o.canTakeOnline && <p style={{ fontSize: 13 }}>اربط حساب الدفع الأول.</p>}
          </article>
        ))
      ) : (
        <p>مفيش خدمات.</p>
      )}
    </section>
  );
}
