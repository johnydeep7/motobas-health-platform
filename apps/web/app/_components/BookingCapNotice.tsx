'use client';

import { useEffect, useState } from 'react';

/**
 * «وصلت للسقف»: the free plan's monthly booking cap, said on the clinic's own dashboard before a patient is told no.
 *
 * The number is the clinic's own month against the cap the owner set in the panel. Nothing here decides anything: the
 * API refuses the booking when the owner chose «إيقاف عند السقف», and this line is the warning that comes first.
 */
type Cap = {
  applies: boolean;
  used: number;
  cap: number;
  limit: number;
  action: 'STOP' | 'WARN';
  overCap: boolean;
  overLimit: boolean;
};

type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;

export default function BookingCapNotice({ call, organizationId }: { call: Call; organizationId: string }) {
  const [cap, setCap] = useState<Cap | null>(null);

  useEffect(() => {
    if (!organizationId) return;
    let live = true;
    void call(`/organizations/${organizationId}/booking-cap`).then((r) => {
      if (!live || !r.ok) return;
      setCap(r.data as Cap);
    });
    return () => {
      live = false;
    };
  }, [call, organizationId]);

  if (!cap || !cap.applies || !cap.overCap) return null;
  const stopped = cap.overLimit && cap.action === 'STOP';
  return (
    <p className={stopped ? 'err' : 'note'} role="status" data-booking-cap-notice>
      {stopped
        ? `وصلت لسقف الباقة المجانية (${cap.used} من ${cap.cap} حجز الشهر ده) — الحجز الجديد موقوف دلوقتي. الترقية تكمّل.`
        : `وصلت لسقف الباقة المجانية (${cap.used} من ${cap.cap} حجز الشهر ده) — الترقية تكمّل.`}
    </p>
  );
}
