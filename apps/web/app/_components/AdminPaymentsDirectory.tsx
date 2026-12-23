'use client';

import { useCallback, useEffect, useState } from 'react';
import ConfirmDialog from './ConfirmDialog';

type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;
type Dest = {
  platformAccountAvailable: boolean;
  organizations: Array<{ id: string; name: string; destination: 'CLINIC' | 'PLATFORM'; hasOwnAccount: boolean }>;
};
type Listing = {
  id: string;
  nameAr: string;
  kind: string;
  specialtyAr: string;
  villageNameAr: string;
  addressText: string | null;
  phone: string | null;
  notes: string | null;
  fieldStatus: Record<string, string>;
  conflicts: Array<{ field: string; note: string }>;
  verificationStatus: string;
  sources: Array<{ url: string; tier: string }>;
};

const ST: Record<string, string> = { CORROBORATED: 'مؤكد من مصدرين', SINGLE: 'مصدر واحد', CONFLICT: 'تعارض', MISSING: 'ناقص' };

/** Admin only. Where each clinic's online payments go, and the review queue for directory listings found in public sources. */
export default function AdminPaymentsDirectory({ call }: { call: Call }) {
  const [tab, setTab] = useState<'pay' | 'dir'>('pay');
  const [msg, setMsg] = useState('');
  const [dest, setDest] = useState<Dest | null>(null);
  const [items, setItems] = useState<Listing[]>([]);
  const [counts, setCounts] = useState<Record<string, Record<string, number>>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [status, setStatus] = useState('UNVERIFIED');
  const loadPay = useCallback(async () => {
    const r = await call('/payment-destinations');
    if (r.ok) setDest(r.data as Dest);
  }, [call]);
  const loadDir = useCallback(async () => {
    const r = await call(`/directory-listings?status=${status}`);
    if (r.ok) {
      const d = r.data as { items: Listing[]; countsBySpecialty: Record<string, Record<string, number>> };
      setItems(d.items);
      setCounts(d.countsBySpecialty);
    }
  }, [call, status]);
  useEffect(() => {
    void loadPay();
  }, [loadPay]);
  useEffect(() => {
    if (tab === 'dir') void loadDir();
  }, [tab, loadDir]);

  const [pending, setPending] = useState<{ id: string; name: string } | null>(null);
  async function applyDestination(id: string, to: 'CLINIC' | 'PLATFORM') {
    const r = await call(`/organizations/${id}/payment-destination`, 'PUT', { destination: to });
    setMsg(r.ok ? 'تم التحويل. العيادة لازم تفعّل الدفع على الخدمات تاني.' : r.status === 400 ? 'حساب ميعاد مش متضبط.' : 'العملية فشلت.');
    void loadPay();
  }
  function switchTo(id: string, to: 'CLINIC' | 'PLATFORM', name: string) {
    if (to === 'PLATFORM') {
      setPending({ id, name });
      return;
    }
    void applyDestination(id, to);
  }
  async function decide(l: Listing, decision: 'VERIFIED' | 'REJECTED') {
    const reason = (reasons[l.id] ?? '').trim();
    if (reason.length < 5) {
      setMsg('اكتب سبب القرار (مثلا: اتأكدت بالتليفون مع صاحب المكان).');
      return;
    }
    const r = await call(`/directory-listings/${l.id}/review`, 'POST', { decision, reason });
    setMsg(r.ok ? (decision === 'VERIFIED' ? 'تم التوثيق وبقى ظاهر للجمهور.' : 'تم الرفض.') : 'العملية فشلت.');
    if (r.ok) void loadDir();
  }
  return (
    <section aria-label="الدفع والأماكن" style={{ margin: '16px 0' }}>
      <button type="button" onClick={() => setTab('pay')}>
        وجهة الدفع الأونلاين
      </button>{' '}
      <button type="button" onClick={() => setTab('dir')}>
        أماكن (غير مؤكد)
      </button>
      {msg && <p className="manage-message">{msg}</p>}
      {tab === 'pay' && (
        <div>
          <p>
            الافتراضي: الفلوس بتروح لحساب كل عيادة. التحويل لحساب المنصة بتاعك متاح للأدمن بس.{' '}
            {dest && !dest.platformAccountAvailable ? 'حساب ميعاد مش متضبط.' : ''}
          </p>
          {dest?.organizations.map((o) => (
            <article className="result-card" key={o.id}>
              <h2>{o.name}</h2>
              <p>
                الوجهة: <strong>{o.destination === 'PLATFORM' ? 'حساب المنصة' : 'حساب العيادة'}</strong> ·{' '}
                {o.hasOwnAccount ? 'حساب العيادة متربط' : 'مفيش حساب متربط للعيادة'}
              </p>
              {o.destination === 'CLINIC' ? (
                <button type="button" disabled={!dest.platformAccountAvailable} onClick={() => void switchTo(o.id, 'PLATFORM', o.name)}>
                  تحويل لحساب المنصة
                </button>
              ) : (
                <button type="button" onClick={() => void switchTo(o.id, 'CLINIC', o.name)}>
                  رجوع لحساب العيادة
                </button>
              )}
            </article>
          ))}
          {dest && !dest.organizations.length && <p>مفيش عيادات موثقة.</p>}
        </div>
      )}
      {tab === 'dir' && (
        <div>
          <label htmlFor="dst">الحالة</label>
          <select id="dst" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="UNVERIFIED">غير مؤكد</option>
            <option value="VERIFIED">مؤكد</option>
            <option value="REJECTED">مرفوض</option>
          </select>
          <p style={{ fontSize: 13 }}>
            {Object.entries(counts)
              .map(([k, v]) => `${k}: ${v.UNVERIFIED ?? 0} غير مؤكد / ${v.VERIFIED ?? 0} مؤكد`)
              .join(' · ')}
          </p>
          {items.map((l) => (
            <article className="result-card" key={l.id}>
              <h2>
                {l.nameAr} <span className="result-type">{l.specialtyAr}</span>
              </h2>
              <p>
                {l.villageNameAr}
                {l.addressText ? ` · ${l.addressText}` : ''}
                {l.phone ? ` · ${l.phone}` : ''}
              </p>
              <p style={{ fontSize: 13 }}>
                درجة التأكد: وجود {ST[l.fieldStatus?.existence] ?? '-'} · عنوان {ST[l.fieldStatus?.addressText] ?? '-'} · تليفون{' '}
                {ST[l.fieldStatus?.phone] ?? '-'}
              </p>
              {l.conflicts?.map((c, i) => (
                <p key={i} style={{ fontSize: 13 }}>
                  تعارض ({c.field}): {c.note}
                </p>
              ))}
              {l.notes && <p style={{ fontSize: 13 }}>ملحوظة: {l.notes}</p>}
              <p style={{ fontSize: 13 }}>
                المصادر:{' '}
                {l.sources.map((s, i) => (
                  <a key={i} href={s.url} target="_blank" rel="noopener noreferrer" dir="ltr">
                    [{i + 1}]{' '}
                  </a>
                ))}
              </p>
              <input
                aria-label="سبب القرار"
                placeholder="سبب القرار"
                value={reasons[l.id] ?? ''}
                onChange={(e) => setReasons((x) => ({ ...x, [l.id]: e.target.value }))}
                style={{ width: '100%', padding: 10, marginBottom: 8 }}
              />
              <div className="result-meta">
                {l.verificationStatus !== 'VERIFIED' && (
                  <button type="button" onClick={() => void decide(l, 'VERIFIED')}>
                    توثيق (يظهر للجمهور)
                  </button>
                )}{' '}
                {l.verificationStatus !== 'REJECTED' && (
                  <button type="button" className="danger-button" onClick={() => void decide(l, 'REJECTED')}>
                    رفض
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={pending !== null}
        title="تحويل فلوس العيادة لحساب المنصة؟"
        description={pending ? `فلوس ${pending.name} هتتحول لحساب ميعاد بدل حساب العيادة. لازم تحوّلها للدكتور بنفسك بعد كده.` : ''}
        confirmLabel="أيوة، حوّلها"
        danger
        onConfirm={() => {
          const target = pending;
          setPending(null);
          if (target) void applyDestination(target.id, 'PLATFORM');
        }}
        onCancel={() => setPending(null)}
      />
    </section>
  );
}
