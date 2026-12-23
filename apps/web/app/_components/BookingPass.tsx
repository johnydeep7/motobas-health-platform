'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { absoluteUrl } from '../_lib/site';

/**
 * «كارت التأكيد»: رقم الحجز في خط كبير وكود يفتحه، عشان اللي رايح العيادة يعرضه على الاستقبال من غير ما يدوّر في
 * رسالة أو يفتح صفحة. الكود بيوصل لصفحة إدارة الحجز، فاللي بيقراه بيقدر يشوف الحجز — عشان كده الكارت بيقول ده صراحةً
 * ومكتوب جنبه إنه ما يتصورش ولا يتبعت لحد غريب.
 */
export default function BookingPass({
  reference,
  token,
  patientName,
  clinicName,
  when,
}: {
  reference: string;
  token: string;
  patientName?: string;
  clinicName?: string;
  when?: string | null;
}) {
  const [qr, setQr] = useState('');

  useEffect(() => {
    const link = absoluteUrl(`/manage-booking#r=${encodeURIComponent(reference)}&t=${encodeURIComponent(token)}`);
    // PNG rather than a markup string: nothing here is HTML, so nothing here can be read as HTML.
    void QRCode.toDataURL(link, { margin: 1, errorCorrectionLevel: 'M', width: 360 })
      .then(setQr)
      .catch(() => setQr(''));
  }, [reference, token]);

  return (
    <section className="booking-pass" data-booking-pass aria-label="كارت التأكيد">
      <p className="pass-eyebrow">كارت التأكيد · اعرضه في العيادة</p>
      {patientName && (
        <p className="pass-name" data-pass-name>
          {patientName}
        </p>
      )}
      <p className="pass-ref" dir="ltr">
        {reference}
      </p>
      {clinicName && <p className="pass-clinic">{clinicName}</p>}
      {when && <p className="pass-when">{when}</p>}
      {qr && <img className="pass-qr" src={qr} alt="كود يفتح صفحة إدارة هذا الحجز" width={180} height={180} />}
      <p className="note">الكود بيفتح صفحة إدارة الحجز، فخليه معاك ومتصوّروش لحد غريب.</p>
    </section>
  );
}
