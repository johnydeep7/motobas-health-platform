'use client';

import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { absoluteUrl } from '../_lib/site';

/**
 * The QR is drawn straight into a canvas. The pixels go into the element and no string ever reaches a `src`
 * attribute. The previous version built a PNG data URL and handed it to an `<img>`: the same picture, but a
 * value taken from the page ended up in an attribute a scanner cannot look inside, so it had to treat it as
 * markup it could not vouch for. The picture is unchanged; the string in the middle is gone.
 */

/**
 * What the clinic puts on its wall: the code at the door, and the screen at reception.
 *
 * The code is a plain link to the clinic's own turn page — no app, no account, and nothing printed on it that goes
 * stale: the list behind it is live. The screen is the same list in large type, opened once on the reception TV and
 * left alone; it refreshes itself.
 */
export default function QueueCodePanel({ branchId }: { branchId: string }) {
  // The page's own paths. Links stay relative: they are for the browser that is already here.
  const turnPath = `/turn/${encodeURIComponent(branchId)}`;
  const screenPath = `/queue/${encodeURIComponent(branchId)}`;
  // A phone camera cannot open "/turn/abc", so the code itself has to carry a full address. It starts as the
  // site's configured address (what the server renders) and is replaced on the client by the address the clinic
  // is actually on, so a code printed from a preview link still points at the real site once it is opened there.
  const [turnUrl, setTurnUrl] = useState(() => absoluteUrl(turnPath));
  const [msg, setMsg] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const url = new URL(turnPath, window.location.href);
    setTurnUrl(`${url.origin}${url.pathname}`);
  }, [turnPath]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || turnUrl === '') return;
    // Drawing can fail (a browser without canvas, a value the encoder rejects). One await inside one try
    // covers both the synchronous throw and the rejected promise, and the flag stops a finished draw from
    // setting state on a panel that has already gone.
    let live = true;
    const draw = async () => {
      try {
        await QRCode.toCanvas(canvas, turnUrl, { margin: 1, errorCorrectionLevel: 'M', width: 440 });
        // The library sizes the element to the drawing resolution; the panel shows it at the 220px the old
        // <img> was given, and the extra pixels are only there to keep it sharp when printed.
        canvas.style.width = '220px';
        canvas.style.height = '220px';
      } catch {
        if (live) setMsg('مقدرناش نرسم الكود.');
      }
    };
    void draw();
    return () => {
      live = false;
    };
  }, [turnUrl]);

  return (
    <div className="manage-form" data-queue-code-panel>
      <div className="section-heading">
        <h2>كود الباب وشاشة الانتظار</h2>
        <span>اطبعه وحطه على باب العيادة</span>
      </div>
      <p className="hint">
        المريض يمسح الكود بكاميرا الموبايل فيشوف دوره في القايمة على طول، من غير ما يكتب أي حاجة. والقايمة اللي على الشاشة هي نفسها اللي
        بيشوفها، وبتتحدث كل ٢٠ ثانية.
      </p>
      {turnUrl !== '' && msg === '' ? (
        <div className="queue-qr" data-queue-qr>
          <canvas
            ref={canvasRef}
            width={220}
            height={220}
            style={{ width: 220, height: 220 }}
            role="img"
            aria-label={`كود (QR) لصفحة الدور: ${turnUrl}`}
          />
        </div>
      ) : (
        <p className="note">{msg || 'بنرسم الكود…'}</p>
      )}
      <p className="note" dir="ltr" data-queue-turn-link>
        {turnUrl}
      </p>
      <div className="inline-actions">
        <a className="btn btn-brand" href={screenPath} target="_blank" rel="noopener noreferrer" data-queue-screen-link>
          افتح شاشة الانتظار
        </a>
        <a className="btn btn-ghost" href={turnPath} target="_blank" rel="noopener noreferrer">
          جرّب الكود زي المريض
        </a>
      </div>
      <p className="hint">لو الشاشة على تلفزيون: افتح اللينك فوق في المتصفح، واضغط زرار ملء الشاشة (F11) عشان يبقى على الشاشة كلها.</p>
    </div>
  );
}
