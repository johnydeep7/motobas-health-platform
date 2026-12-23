'use client';

import { useEffect, useState } from 'react';
import { apiClient } from '../_lib/api-client';
import { loadSavedBooking } from '../_lib/saved-booking';
import QueueBoard from './QueueBoard';

const api = apiClient();

/**
 * The page a patient lands on after scanning the code at the clinic's door: the clinic's live list, with their own turn
 * highlighted when this device is the one that made the booking. Nothing is asked of them — the booking they already
 * have on the phone is what identifies them, and a patient who booked elsewhere on another phone still sees the list.
 */
export default function TurnPanel({ branchId }: { branchId: string }) {
  const [ownPosition, setOwnPosition] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const saved = loadSavedBooking();
    if (!saved) {
      setChecked(true);
      return;
    }
    void (async () => {
      const response = await api('/bookings/manage/lookup', 'POST', { publicReference: saved.reference, manageToken: saved.token });
      if (response.ok) {
        const data = response.data as { queue?: { position: number } | null; branchId?: string } | null;
        // Only the clinic this booking belongs to: a saved booking at another place must not be pinned on this board.
        if (data?.queue?.position && (!data.branchId || data.branchId === branchId)) setOwnPosition(data.queue.position);
      }
      setChecked(true);
    })();
  }, [branchId]);

  return (
    <>
      <QueueBoard branchId={branchId} mode="patient" ownPosition={ownPosition} />
      {checked && ownPosition === null && (
        <p className="note" data-turn-no-booking>
          مش لاقيين حجز على الجهاز ده. لو حجزت من جهاز تاني، افتح <a href="/manage-booking">إدارة الحجز</a> واكتب رقم الحجز ورمز الإدارة،
          وهتشوف دورك هناك.
        </p>
      )}
    </>
  );
}
