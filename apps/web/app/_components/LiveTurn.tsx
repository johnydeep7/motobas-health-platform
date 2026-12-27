'use client';

import { useEffect, useState } from 'react';
import { apiBase } from '../_lib/api-base';
import { arabicDigits } from '../_lib/digits';

/**
 * «دورك دلوقتي»: the patient's own place in the clinic's live queue, on the page that already shows their booking.
 *
 * The page refreshes the booking itself every ten seconds; this card is the part that changes minute by minute while
 * somebody sits in a waiting room, so it reads the queue on its own and says only three things: where they stand, how
 * many people are before them, and whether it is their turn. When the clinic does not run the queue, or the visit is
 * not today, the card draws nothing at all — no empty box and no promise the clinic cannot keep.
 */
type Turn = {
  enabled: boolean;
  onBoard?: boolean;
  clinic?: { name: string; branch: string };
  status?: string;
  state?: 'WAITING' | 'NOW' | 'DONE' | 'NO_SHOW' | null;
  position?: number | null;
  ahead?: number | null;
  waiting?: number;
  updatedAt: string;
};

/** The queue moves when a patient arrives or a visit ends, so half a minute is often enough to be right. */
const REFRESH_MS = 30_000;

export default function LiveTurn({ reference, token }: { reference: string; token: string }) {
  const [turn, setTurn] = useState<Turn | null>(null);

  useEffect(() => {
    const ref = reference.trim();
    const code = token.trim();
    if (!ref || !code) return;
    let alive = true;
    const read = async () => {
      try {
        const response = await fetch(`${apiBase}/bookings/manage/queue`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ publicReference: ref, manageToken: code }),
          cache: 'no-store',
        });
        // A refused read is not news for the patient: the booking card above already says what is wrong with the code.
        if (!response.ok) return;
        const body = (await response.json()) as Turn;
        if (alive) setTurn(body);
      } catch {
        // Offline or a slow server: the last good answer stays on screen instead of a scary message.
      }
    };
    void read();
    const timer = setInterval(() => void read(), REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [reference, token]);

  if (!turn?.enabled || !turn.onBoard || !turn.state) return null;

  const clinic = turn.clinic ? `${turn.clinic.name} — ${turn.clinic.branch}` : '';

  return (
    <section className={turn.state === 'NOW' ? 'live-turn is-now' : 'live-turn'} aria-live="polite" data-live-turn={turn.state}>
      <h3>دورك في العيادة</h3>
      {turn.state === 'NOW' ? (
        <p className="live-turn-lead" data-live-turn-now>
          دورك الآن — ادخل للعيادة.
        </p>
      ) : turn.state === 'WAITING' ? (
        <>
          <p className="live-turn-number" data-live-turn-position>
            دورك رقم {arabicDigits(turn.position ?? 0)}
          </p>
          <p>
            {(turn.ahead ?? 0) > 0
              ? `فاضل ${arabicDigits(turn.ahead ?? 0)} قبلك في القايمة.`
              : 'إنت أول واحد في القايمة، خليك قريب من الاستقبال.'}
          </p>
        </>
      ) : turn.state === 'DONE' ? (
        <p data-live-turn-done>زيارتك خلصت. شكرًا إنك استخدمت ميعاد.</p>
      ) : (
        <p data-live-turn-no-show>مسجل إنك ماحضرش. لو ده مش صحيح، كلم العيادة.</p>
      )}
      {clinic && <p className="hint">{clinic}</p>}
      <p className="note">
        {turn.state === 'WAITING' || turn.state === 'NOW'
          ? `القايمة بتتحدّث لوحدها كل ${arabicDigits(REFRESH_MS / 1000)} ثانية. سيب الصفحة مفتوحة.`
          : 'لو محتاج حاجة، كلم العيادة على رقمها اللي في صفحة الحجز.'}
      </p>
    </section>
  );
}
