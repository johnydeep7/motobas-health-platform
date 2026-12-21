'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { absoluteUrl } from '../_lib/site';

/** The QR as an SVG data URL: no canvas, so the same code renders in the browser and in a test. */
async function qrDataUrl(text: string): Promise<string> {
  const svg = await QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * What the clinic puts on its wall: the code at the door, and the screen at reception.
 *
 * The code is a plain link to the clinic's own turn page — no app, no account, and nothing printed on it that goes
 * stale: the list behind it is live. The screen is the same list in large type, opened once on the reception TV and
 * left alone; it refreshes itself.
 */
export default function QueueCodePanel({ branchId }: { branchId: string }) {
  // Built from the address the clinic is actually on, so a code printed from a preview link still points at the real
  // site once it is opened there.
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const turnHref = origin ? `${origin}/turn/${branchId}` : absoluteUrl(`/turn/${branchId}`);
  const screenHref = origin ? `${origin}/queue/${branchId}` : absoluteUrl(`/queue/${branchId}`);
  const [qr, setQr] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => { void qrDataUrl(turnHref).then(setQr).catch(() => setMsg('مقدرناش نرسم الكود.')); }, [turnHref]);

  return <div className="manage-form" data-queue-code-panel>
    <div className="section-heading"><h2>كود الباب وشاشة الانتظار</h2><span>اطبعه وحطه على باب العيادة</span></div>
    <p className="hint">المريض يمسح الكود بكاميرا الموبايل فيشوف دوره في القايمة على طول، من غير ما يكتب أي حاجة. والقايمة اللي على الشاشة هي نفسها اللي بيشوفها، وبتتحدث كل ٢٠ ثانية.</p>
    {qr
      ? <div className="queue-qr" data-queue-qr><img src={qr} alt={`كود QR لصفحة الدور: ${turnHref}`} width={220} height={220} /></div>
      : <p className="note">{msg || 'بنرسم الكود…'}</p>}
    <p className="note" dir="ltr" data-queue-turn-link>{turnHref}</p>
    <div className="inline-actions">
      <a className="btn btn-brand" href={screenHref} target="_blank" rel="noopener noreferrer" data-queue-screen-link>افتح شاشة الانتظار</a>
      <a className="btn btn-ghost" href={turnHref} target="_blank" rel="noopener noreferrer">جرّب الكود زي المريض</a>
    </div>
    <p className="hint">لو الشاشة على تلفزيون: افتح اللينك فوق في المتصفح، واضغط F11 عشان يبقى على الشاشة كلها.</p>
  </div>;
}
