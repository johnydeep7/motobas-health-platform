'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import SiteHeader from '../../_components/SiteHeader';
import { apiClient } from '../../_lib/api-client';
import { forgetWaitlistLink, savedWaitlistLink } from '../../_lib/waitlist';
import { useConfirm } from '../../_lib/use-confirm';
import type { WaitlistStatusView } from '../../_lib/waitlist';

const api = apiClient();
const when = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short' });

/**
 * «دوري في القايمة»: where the patient stands, from the link they kept. It is also the way back for a patient whose
 * browser never allowed notifications: the offer is on this page for the same window, and they can take it here.
 */
export default function WaitlistStatusPage() {
  return (
    <Suspense fallback={<p className="manage-message">بنجهّز دورك…</p>}>
      <StatusScreen />
    </Suspense>
  );
}

function StatusScreen() {
  const params = useSearchParams();
  const [entryId, setEntryId] = useState(params.get('e') ?? '');
  const [token, setToken] = useState(params.get('t') ?? '');
  const [view, setView] = useState<WaitlistStatusView | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'bad-link' | 'left'>('loading');
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirm();

  const load = useCallback(async (id: string, secret: string) => {
    if (!id || !secret) {
      const saved = savedWaitlistLink();
      if (!saved) {
        setState('bad-link');
        return;
      }
      setEntryId(saved.entryId);
      setToken(saved.token);
      return;
    }
    const res = await api('/bookings/waitlist/status', 'POST', { entryId: id, token: secret });
    if (!res.ok) {
      setState('bad-link');
      return;
    }
    setView(res.data as WaitlistStatusView);
    setState('ready');
  }, []);

  useEffect(() => {
    void load(entryId, token);
  }, [entryId, token, load]);

  /** «شيل نفسي»: off the list, with the link this device kept. The button asks first, then the page says it is done. */
  const leave = async () => {
    setBusy(true);
    const res = await api('/bookings/waitlist/leave', 'DELETE', { entryId, token });
    setBusy(false);
    if (!res.ok) {
      setState('bad-link');
      return;
    }
    forgetWaitlistLink();
    setView(null);
    setState('left');
  };

  const statusText: Record<string, string> = {
    WAITING: 'إنت في القايمة، ومستنيين ميعاد يفضى.',
    OFFERED: 'فيه ميعاد فتح واتعرض عليك — تقدر تاخده من تحت.',
    CLAIMED: 'خدت الميعاد، وبقى طلب حجز عند العيادة.',
    EXPIRED: 'فاتت مدة العرض اللي وصلك، فالميعاد راح للي بعدك. تقدر تسجل تاني.',
    CANCELLED: 'إنت مش في القايمة.',
  };

  return (
    <>
      <SiteHeader />
      <main className="wrap manage-page">
        <h1>دوري في قايمة الانتظار</h1>
        {state === 'loading' ? <p className="loading-note">بنجيب دورك…</p> : null}
        {state === 'bad-link' ? (
          <p className="manage-message" role="alert">
            اللينك ده مش صالح. افتح اللينك اللي وصلك بعد التسجيل، أو سجّل في القايمة تاني من صفحة العيادة.
          </p>
        ) : null}
        {view ? (
          <>
            <p className="manage-message" role="status">
              {view.service} · {view.clinic} — {view.branch}
              <br />
              يوم {view.dayKey}
              {view.position ? ` · إنت رقم ${view.position}` : ''}
            </p>
            <p className="hint">{statusText[view.status] ?? ''}</p>
            {view.status === 'WAITING' || view.status === 'OFFERED' ? (
              <button
                type="button"
                className="chip"
                disabled={busy}
                data-waitlist-leave
                onClick={() =>
                  confirm({
                    title: 'تشيل نفسك من القايمة؟',
                    description: 'هنشيل اسمك ورقمك من قايمة اليوم ده، ومش هيوصلك إشعار لو ميعاد فضى. تقدر تسجل تاني في أي وقت.',
                    confirmLabel: 'شيلني',
                    danger: true,
                    onConfirm: () => void leave(),
                  })
                }
              >
                {busy ? 'بنشيل اسمك…' : 'شيل نفسي من القايمة'}
              </button>
            ) : null}
            {view.offer ? (
              <p className="security-note" role="status">
                فيه ميعاد متاح لك: <strong>{when.format(new Date(view.offer.startsAt))}</strong>.{' '}
                <a href={`/waitlist/offer?o=${view.offer.id}&t=${encodeURIComponent(view.offer.token)}`}>افتح الميعاد وخده</a>
              </p>
            ) : null}
          </>
        ) : null}
        {state === 'left' ? (
          <p className="security-note" role="status">
            شيلنا اسمك من القايمة. لو غيرت رأيك، سجّل تاني من صفحة العيادة في أي وقت.
          </p>
        ) : null}
        {dialog}
      </main>
    </>
  );
}
