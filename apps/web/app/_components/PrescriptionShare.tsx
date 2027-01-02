'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { absoluteUrl } from '../_lib/site';
import { arabicDateTime } from '../_lib/digits';

/**
 * «كود الصيدلي»: the code the patient shows at the pharmacy. The QR opens the pharmacist's screen for this one
 * prescription, and it stops working at the time the doctor chose.
 */
export default function PrescriptionShare({ token, expiresAt }: { token: string; expiresAt: string }) {
  const [qr, setQr] = useState('');

  useEffect(() => {
    void QRCode.toDataURL(absoluteUrl(`/pharmacy/scan?t=${token}`), { margin: 1, errorCorrectionLevel: 'M', width: 300 })
      .then(setQr)
      .catch(() => setQr(''));
  }, [token]);

  return (
    <div className="rx-share" data-rx-share>
      {qr && <img src={qr} alt="كود الصيدلي" width={150} height={150} />}
      <p className="note">اعرض الكود ده للصيدلي لحد {arabicDateTime(expiresAt)}.</p>
      <p className="note" dir="ltr">
        {token}
      </p>
    </div>
  );
}
