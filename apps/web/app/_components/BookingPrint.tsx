'use client';

import { useState } from 'react';

/**
 * «نسخة مطبوعة من تأكيد الحجز»: one A4 sheet the browser prints itself.
 *
 * No PDF library and nothing to pay for: `window.print()` and the `@media print` rule that already hides the app for
 * the visit sheet. The sheet carries what the person at the desk asks for — the booking number, the code that opens the
 * booking, the clinic and the appointment — in Arabic, from the record the page already holds.
 *
 * The code is printed with the warning that sits beside it on screen: it opens the booking, so a copy left on a
 * reception desk is a booking anyone can cancel. The patient decides whether to print it.
 */
export default function BookingPrint({
  reference,
  token,
  patientName,
  clinicName,
  branchName,
  address,
  when,
  status,
  serviceName,
  doctorName,
}: {
  reference: string;
  token: string;
  patientName?: string | null;
  clinicName?: string | null;
  branchName?: string | null;
  address?: string | null;
  when?: string | null;
  status?: string | null;
  serviceName?: string | null;
  doctorName?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const printedAt = new Intl.DateTimeFormat('ar-EG', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Cairo' }).format(
    new Date(),
  );
  if (!open)
    return (
      <button type="button" className="chip" onClick={() => setOpen(true)}>
        نسخة للطباعة
      </button>
    );
  return (
    <div className="print-wrap" role="dialog" aria-label="تأكيد الحجز للطباعة">
      <div className="print-actions no-print">
        <button type="button" className="btn btn-brand btn-sm" onClick={() => window.print()}>
          اطبع
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
          إغلاق
        </button>
      </div>
      <article className="print-sheet booking-print" dir="rtl" data-booking-print>
        <header className="print-head">
          <div>
            <h1>تأكيد حجز</h1>
            <p className="print-sub">{status ?? ''}</p>
          </div>
          <div className="print-meta">
            <p>
              <strong>رقم الحجز:</strong> <span dir="ltr">{reference}</span>
            </p>
            {when && (
              <p>
                <strong>الميعاد:</strong> {when}
              </p>
            )}
          </div>
        </header>

        <p className="print-ref" dir="ltr">
          {reference}
        </p>

        <ul className="print-list">
          {patientName && (
            <li>
              <span>اسم المريض</span>
              <strong>{patientName}</strong>
            </li>
          )}
          {clinicName && (
            <li>
              <span>العيادة</span>
              <strong>
                {clinicName}
                {branchName ? ` — ${branchName}` : ''}
              </strong>
            </li>
          )}
          {serviceName && (
            <li>
              <span>الخدمة</span>
              <strong>
                {serviceName}
                {doctorName ? ` · د. ${doctorName}` : ''}
              </strong>
            </li>
          )}
          {address && (
            <li>
              <span>العنوان</span>
              <strong>{address}</strong>
            </li>
          )}
          <li>
            <span>رمز إدارة الحجز</span>
            <strong dir="ltr">{token}</strong>
          </li>
        </ul>

        <p className="note">الرمز بيفتح صفحة إدارة الحجز، فخليه معاك ومتصوّروش ولا تسيبه في مكان عام.</p>

        <footer className="print-foot">
          <span>ميعاد — من البيت للعيادة على ميعاد</span>
          <span>طُبع في {printedAt}</span>
        </footer>
      </article>
    </div>
  );
}
