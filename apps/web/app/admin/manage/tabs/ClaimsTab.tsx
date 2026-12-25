'use client';

import { useCallback, useEffect, useState } from 'react';
import { ORG_STATUS, KINDS, CLAIM_STATUS } from '../labels';
import { ReasonBtn, errOf } from '../shared';
import { api } from '../shared';
import type { Json, Claim } from '../types';
import { PlaceName } from '../../../_lib/place-name';

export function ClaimsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<Claim[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [status, setStatus] = useState('PENDING');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    const r = await api(`/manage/directory-claims?status=${status}`);
    if (r.ok) {
      const d = r.data as { items?: Claim[]; counts?: Record<string, number> };
      setItems(d.items ?? []);
      setCounts(d.counts ?? {});
      setErr('');
    } else setErr(r.status === 401 ? 'الجلسة انتهت. حدّث الصفحة وسجّل الدخول تاني.' : `تعذّر تحميل الطلبات (${r.status}). جرّب تاني.`);
    setLoading(false);
  }, [status]);
  useEffect(() => {
    void load();
  }, [load]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  async function decide(c: Claim, decision: 'VERIFIED' | 'REJECTED', reason: string): Promise<string> {
    if (!c.organization) return 'الطلب ملوش منشأة مرتبطة، فمفيش حاجة تتوثّق.';
    const r = await api(`/manage/organizations/${c.organization.id}/status`, 'POST', { status: decision, reason });
    if (!r.ok) return errOf(r.data as Json);
    const claim = (r.data as { claim?: { linked: boolean; phoneFilled: boolean } | null }).claim;
    setMsg(
      decision === 'REJECTED'
        ? 'اترفض الطلب، والمنشأة اللي كان هيعملها اتقفلت.'
        : claim?.linked
          ? `اتوثّقت المنشأة واتربط المكان بصفحتها${claim.phoneFilled ? '، واتحط رقم المكان اللي في الطلب' : ''}.`
          : 'اتوثّقت المنشأة، بس المكان مربوط بمنشأة تانية. فك الربط من تبويب «الأماكن» الأول.',
    );
    void load();
    return '';
  }
  async function decideOnly(c: Claim, approve: boolean, note: string): Promise<string> {
    const r = await api(`/manage/directory-claims/${c.id}/decision`, 'POST', { approve, note });
    if (!r.ok) return errOf(r.data as Json);
    setMsg(
      approve
        ? 'اتسجل إن المكان ده بتاع اللي في الطلب. لسه محتاج يعمل حساب من «سجّل مكانك» عشان يستلم الصفحة بنفسه.'
        : 'اترفض الطلب، ومفيش حاجة اتغيرت على المكان.',
    );
    void load();
    return '';
  }
  return (
    <>
      <h2>طلبات استلام الصفحات</h2>
      <p className="hint">
        صاحب المكان بيبعت طلب من زرار «أنا صاحب المكان» اللي على صفحة المكان، أو بحساب كامل من «سجّل مكانك». الطلب بيعمل منشأة قيد المراجعة،
        وأنت اللي بتقرر: الاعتماد بيوثّق المنشأة ويربط المكان بيها، ولو المكان كان ملوش رقم بيتحط الرقم اللي في الطلب. مفيش حاجة بتتفعّل
        لوحدها.
      </p>
      <div className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {(['PENDING', 'APPROVED', 'REJECTED'] as const).map((k) => (
          <button key={k} type="button" className={status === k ? 'chip on' : 'chip'} onClick={() => setStatus(k)}>
            {CLAIM_STATUS[k]}
            {counts[k] ? ` (${counts[k]})` : ''}
          </button>
        ))}
        <span className="note">الإجمالي {total}</span>
      </div>
      {loading && (
        <p className="manage-message" role="status">
          جاري تحميل الطلبات...
        </p>
      )}
      {!loading && err && (
        <div className="manage-panel" role="alert">
          <p style={{ color: '#b00', margin: 0 }}>{err}</p>
          <button type="button" onClick={() => void load()}>
            جرّب تاني
          </button>
        </div>
      )}
      {!loading &&
        !err &&
        (items.length ? (
          <div className="results-list">
            {items.map((c) => (
              <article className="result-card" key={c.id}>
                <h2>
                  {c.listing.nameAr}{' '}
                  <span className="result-type">
                    {KINDS[c.listing.kind] ?? 'مكان'} · {c.listing.villageNameAr} · {CLAIM_STATUS[c.status] ?? 'حالة غير معروفة'}
                  </span>
                </h2>
                <p>
                  مقدّم الطلب: <strong>{c.contactName}</strong>
                  {c.contactPhone ? ` · تليفون: ${c.contactPhone}` : ''}
                  {c.contactEmail ? ` · إيميل: ${c.contactEmail}` : ''}
                </p>
                {c.user && (
                  <p className="note">
                    الحساب: {c.user.displayName}
                    {c.user.email ? ` · ${c.user.email}` : ''}
                    {c.user.phone ? ` · ${c.user.phone}` : ''}
                  </p>
                )}
                <p>
                  تليفون المكان في الطلب: {c.submittedPlacePhone ? <span dir="ltr">{c.submittedPlacePhone}</span> : 'مفيش'}
                  {c.listing.phone ? ` · على الصفحة دلوقتي: ${c.listing.phone}` : ' · الصفحة ملهاش رقم لسه'}
                </p>
                {c.specialtyAr && <p className="note">التخصص وقت الطلب: {c.specialtyAr}</p>}
                {c.message && <p className="note">ملاحظة الطالب: {c.message}</p>}
                <p>
                  {c.organization ? (
                    <>
                      المنشأة: <strong>{c.organization.name}</strong> ·{' '}
                      {ORG_STATUS[c.organization.verificationStatus] ?? c.organization.verificationStatus}
                    </>
                  ) : (
                    'مفيش منشأة مرتبطة'
                  )}
                </p>
                {c.listing.organizationId && c.listing.organizationId !== c.organization?.id && (
                  <p className="note">المكان ده مربوط بمنشأة تانية. الاعتماد مش هيسحبه منها.</p>
                )}
                <p className="note">
                  اتقدّم {new Date(c.createdAt).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' })}
                  {c.decidedAt
                    ? ` · اتقرر ${new Date(c.decidedAt).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short', year: 'numeric' })}`
                    : ''}
                </p>
                <div className="result-meta" style={{ flexWrap: 'wrap' }}>
                  <a href={`/directory/place/${c.listing.id}`} target="_blank" rel="noopener noreferrer">
                    افتح صفحة المكان
                  </a>
                  {c.status === 'PENDING' && c.organization && (
                    <>
                      <ReasonBtn label="اعتماد واستلام الصفحة" onRun={(reason) => decide(c, 'VERIFIED', reason)} />
                      <ReasonBtn label="رفض الطلب" danger onRun={(reason) => decide(c, 'REJECTED', reason)} />
                    </>
                  )}
                  {/* A claim that came from «أنا صاحب المكان» has no account yet: the owner's decision is the record of it. */}
                  {c.status === 'PENDING' && !c.organization && (
                    <>
                      <ReasonBtn label="اعتماد الطلب" onRun={(reason) => decideOnly(c, true, reason)} />
                      <ReasonBtn label="رفض الطلب" danger onRun={(reason) => decideOnly(c, false, reason)} />
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="manage-message">مفيش طلبات في الحالة دي.</p>
        ))}
    </>
  );
}
