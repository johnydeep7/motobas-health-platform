'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import SiteHeader from '../../_components/SiteHeader';
import { apiClient } from '../../_lib/api-client';

const api = apiClient();
const when = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short' });

type Offer = {
  id: string;
  status: string;
  expiresAt: string;
  startsAt: string;
  endsAt: string;
  clinic: string;
  branch: string;
  address: string;
  service: string;
  patientName: string;
  token: string;
};

/**
 * «الميعاد اللي كنت مستنيه فتح»: the page the notification opens, and the only place a patient takes the freed time.
 *
 * The link carries the offer's own secret, so it works on the phone that got the notification and on any other device
 * they open it on, with no account and no code to type. The clock on the page is the server's deadline, and the answer
 * is refused by the API the same way once it passes — the page never promises a minute the server will not honour.
 */
export default function WaitlistOfferPage() {
  // `useSearchParams` reads the address, so Next needs the page inside a boundary before it can prerender it.
  return (
    <Suspense fallback={<p className="manage-message">بنجهّز الميعاد…</p>}>
      <OfferScreen />
    </Suspense>
  );
}

function OfferScreen() {
  const params = useSearchParams();
  const offerId = params.get('o') ?? '';
  const token = params.get('t') ?? '';
  const [offer, setOffer] = useState<Offer | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'taken' | 'declined' | 'gone' | 'bad-link'>('loading');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState('');

  const load = useCallback(async () => {
    if (!offerId || !token) {
      setState('bad-link');
      return;
    }
    const res = await api(`/public/waitlist/offers/${encodeURIComponent(offerId)}?t=${encodeURIComponent(token)}`);
    if (!res.ok) {
      setState('bad-link');
      return;
    }
    const data = res.data as Offer;
    setOffer(data);
    setState(data.status === 'SENT' ? 'ready' : data.status === 'ACCEPTED' ? 'taken' : data.status === 'DECLINED' ? 'declined' : 'gone');
  }, [offerId, token]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!offer) return;
    const tick = () => {
      const ms = new Date(offer.expiresAt).getTime() - Date.now();
      if (ms <= 0) {
        setLeft('');
        setState((current) => (current === 'ready' ? 'gone' : current));
        return;
      }
      const minutes = Math.floor(ms / 60_000);
      const seconds = Math.floor((ms % 60_000) / 1000);
      setLeft(`${minutes}:${String(seconds).padStart(2, '0')}`);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [offer]);

  const answer = async (what: 'accept' | 'decline') => {
    setBusy(true);
    setError('');
    const res = await api(`/public/waitlist/offers/${encodeURIComponent(offerId)}/${what}`, 'POST', { token });
    setBusy(false);
    if (!res.ok) {
      const code = (res.data as { code?: string }).code;
      setError(code === 'WAITLIST_OFFER_CLOSED' ? 'الميعاد ده خلص وقته وراح للي بعدك.' : 'مقدرناش نسجل ردك. جرّب تاني.');
      setState('gone');
      return;
    }
    setState(what === 'accept' ? 'taken' : 'declined');
  };

  return (
    <>
      <SiteHeader />
      <main className="wrap manage-page">
        <h1>الميعاد اللي كنت مستنيه</h1>
        {state === 'loading' ? <p className="loading-note">بنجيب تفاصيل الميعاد…</p> : null}
        {state === 'bad-link' ? (
          <p className="manage-message" role="alert">
            اللينك ده مش صالح أو انتهت صلاحيته. سجّل في قايمة الانتظار تاني من صفحة العيادة.
          </p>
        ) : null}
        {offer && state !== 'bad-link' ? (
          <>
            <p className="manage-message" role="status" data-offer-time>
              {offer.service} · {offer.clinic} — {offer.branch}
              <br />
              <strong>{when.format(new Date(offer.startsAt))}</strong>
            </p>
            {offer.address ? <p className="hint">{offer.address}</p> : null}
            {state === 'ready' ? (
              <>
                <p className="hint" role="status">
                  الميعاد محجوز لك {left ? `لمدة ${left} دقيقة` : 'لحظات'} — أول واحد يرد بياخده.
                </p>
                {error ? (
                  <p className="field-error" role="alert">
                    {error}
                  </p>
                ) : null}
                <div className="chips">
                  <button type="button" className="btn btn-brand" disabled={busy} onClick={() => void answer('accept')} data-offer-accept>
                    {busy ? 'بنسجل…' : 'عايز الميعاد ده'}
                  </button>
                  <button type="button" className="chip" disabled={busy} onClick={() => void answer('decline')}>
                    مش هقدر
                  </button>
                </div>
              </>
            ) : null}
            {state === 'taken' ? (
              <p className="security-note" role="status">
                تمام، الميعاد بقى لك كطلب حجز. العيادة هتأكده وهتتصل بيك على رقمك، وتقدر تتابعه برقم الحجز.
              </p>
            ) : null}
            {state === 'declined' ? (
              <p className="security-note" role="status">
                تمام، الميعاد راح للي بعدك، وإنت لسه في القايمة لباقي اليوم.
              </p>
            ) : null}
            {state === 'gone' ? (
              <p className="security-note" role="status">
                الميعاد ده خلص وقته وراح للي بعدك. هنيبلغك أول ما يفضى غيره.
              </p>
            ) : null}
          </>
        ) : null}
      </main>
    </>
  );
}
