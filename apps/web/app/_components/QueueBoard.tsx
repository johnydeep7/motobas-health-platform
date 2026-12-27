'use client';

import { useEffect, useState } from 'react';
import { apiBase } from '../_lib/api-base';
import { arabicDigits } from '../_lib/digits';

/** One turn on the clinic's list: the position, the short label, and where it stands. */
type QueueRow = { position: number | null; label: string; startsAt: string | null; state: 'NOW' | 'DONE' | 'WAITING' | 'NO_SHOW' };
type QueueData = {
  /** The clinic's own switch, with the platform's above it: closed means this list is not a list at all. */
  enabled: boolean;
  branch: { id: string; name: string; organizationName: string };
  now: { position: number; label: string; startsAt: string | null } | null;
  waiting: number;
  list: QueueRow[];
  updatedAt: string;
};

const clock = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' });
const timeOf = (iso: string | null) => (iso ? clock.format(new Date(iso)) : '');
/** How often the board reads the clinic's list: often enough to be useful on a wall, cheap enough for a free tier. */
const REFRESH_MS = 20_000;

/**
 * The clinic's own waiting list, drawn twice from one read: a wall screen at reception and the patient's phone after
 * scanning the code at the door. It is the same list the clinic sees, reduced to a first name and a letter, so a
 * screen on a wall never shows a full name.
 */
export default function QueueBoard({
  branchId,
  mode,
  ownPosition,
}: {
  branchId: string;
  mode: 'screen' | 'patient';
  ownPosition?: number | null;
}) {
  const [data, setData] = useState<QueueData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const read = async () => {
      try {
        const response = await fetch(`${apiBase}/bookings/queue/${branchId}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as QueueData;
        if (alive) {
          setData(body);
          setError('');
        }
      } catch {
        if (alive) setError('مقدرناش نجيب القايمة دلوقتي. بنحاول تاني.');
      }
    };
    void read();
    const timer = setInterval(() => {
      void read();
    }, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [branchId]);

  if (error && !data)
    return (
      <p className="error" data-queue-error>
        {error}
      </p>
    );
  if (!data)
    return (
      <p className="note" data-queue-loading>
        بنقرأ القايمة…
      </p>
    );

  // A clinic that does not run a queue answers «مقفول» and no rows: the page says so instead of an empty list that
  // looks like «مفيش حد مستني».
  if (!data.enabled)
    return (
      <p className="note" data-queue-closed>
        العيادة دي مش شغالة بالطابور الحي دلوقتي. اعرف ميعادك من صفحة حجزك، أو كلم الاستقبال.
      </p>
    );

  const now = data.now;
  const waiting = data.list.filter((row) => row.state === 'WAITING');

  return (
    <div className={mode === 'screen' ? 'queue-board queue-screen' : 'queue-board'} data-queue-board>
      <header className="queue-head">
        <h2>{data.branch.organizationName}</h2>
        <p>{data.branch.name}</p>
      </header>

      <section className="queue-now" aria-live="polite" data-queue-now>
        <p className="queue-now-label">الدور الحالي</p>
        {now ? (
          <>
            <p className="queue-now-number">{arabicDigits(now.position)}</p>
            <p className="queue-now-name">{now.label}</p>
            {now.startsAt && <p className="queue-now-time">{timeOf(now.startsAt)}</p>}
          </>
        ) : (
          <p className="queue-now-empty">
            لسه محدش اتسجل وصوله. أول ميعاد النهاردة {waiting[0] ? `الساعة ${timeOf(waiting[0].startsAt)}` : 'لسه محدش حجز'}.
          </p>
        )}
      </section>

      {typeof ownPosition === 'number' && (
        <p className="queue-own" data-queue-own>
          دورك في القايمة رقم {arabicDigits(ownPosition)}
          {now ? `، وفاضل ${arabicDigits(Math.max(0, ownPosition - now.position))} قبلك` : ''}.
        </p>
      )}

      <section className="queue-list">
        <div className="section-heading">
          <h3>{mode === 'screen' ? 'المستنيين' : 'اللي مستنيين بعدك'}</h3>
          <span>{arabicDigits(data.waiting)} في الانتظار</span>
        </div>
        {waiting.length === 0 ? (
          <p className="note" data-queue-empty>
            مفيش حد مستني دلوقتي.
          </p>
        ) : (
          <ol>
            {waiting.map((row) => (
              <li key={row.position} data-queue-row={row.position} className={row.position === ownPosition ? 'is-own' : undefined}>
                {/* A row on the waiting list always has a place; the null case only exists for the finished rows the
                    wall never draws, and an empty span is the honest answer if one ever reached here. */}
                <span className="queue-pos">{row.position === null ? '' : arabicDigits(row.position)}</span>
                <span className="queue-name">{row.label}</span>
                <span className="queue-time">{timeOf(row.startsAt)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <p className="note queue-foot">
        آخر تحديث {timeOf(data.updatedAt)} · بيتحدث كل {arabicDigits(REFRESH_MS / 1000)} ثانية
      </p>
      {error && (
        <p className="error" role="status">
          {error}
        </p>
      )}
    </div>
  );
}
