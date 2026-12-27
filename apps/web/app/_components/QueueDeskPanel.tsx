'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { arabicDigits } from '../_lib/digits';
import { useConfirm } from '../_lib/use-confirm';

/**
 * «الطابور الحي» at the desk: today at this branch, every booking with where it stands, and one tap for each thing the
 * desk does — the patient arrived, the visit is done, the patient did not come.
 *
 * The board reads itself every few seconds, because the desk keeps it open on a screen all day and nobody presses
 * refresh between patients. The same read answers the wall screen and the patient's own phone, so the three cannot
 * disagree about who is next. Nothing is stored here: every tap is the same booking action the day screen already had.
 */
type DeskRow = {
  id: string;
  publicReference: string;
  name: string;
  service: string;
  doctor: string | null;
  startsAt: string | null;
  status: string;
  position: number | null;
  state: 'WAITING' | 'NOW' | 'DONE' | 'NO_SHOW';
};
type DeskQueue = {
  enabled: boolean;
  branch: { id: string; name: string; organizationName: string };
  counts: { waiting: number; inProgress: number; done: number; noShow: number };
  list: DeskRow[];
  updatedAt: string;
};

type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: Record<string, unknown> }>;

const clock = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });
const timeOf = (iso: string | null) => (iso ? clock.format(new Date(iso)) : '');

/** How often the desk board re-reads the queue: quick enough to feel live, cheap enough for the free tier. */
const REFRESH_MS = 15_000;

/** The chip on each row, in the words the desk uses. */
const STATE_AR: Record<DeskRow['state'], string> = {
  WAITING: 'منتظر',
  NOW: 'جاري',
  DONE: 'تم',
  NO_SHOW: 'لم يحضر',
};

export default function QueueDeskPanel({
  call,
  organizationId,
  branchId,
  onChanged,
}: {
  call: Call;
  organizationId: string;
  branchId: string;
  onChanged?: () => void;
}) {
  const [data, setData] = useState<DeskQueue | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const { confirm, dialog } = useConfirm();
  const [msg, setMsg] = useState('');
  // A tap must not be undone by a refresh that started before it: the newest read wins, and an old one is dropped.
  const readSeq = useRef(0);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const seq = ++readSeq.current;
      const r = await call(`/bookings/organizations/${organizationId}/branches/${branchId}/queue`, 'GET', undefined, signal);
      if (signal?.aborted || seq !== readSeq.current) return;
      if (r.ok) {
        setData(r.data as unknown as DeskQueue);
        setError('');
      } else setError('مقدرناش نقرا الطابور دلوقتي. بنحاول تاني.');
    },
    [branchId, call, organizationId],
  );

  // The desk polls this queue, so the timer and the read both belong to the mount: leaving the panel stops the poll
  // and cancels whatever it had in flight.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    const timer = setInterval(() => void load(controller.signal), REFRESH_MS);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [load]);

  const act = async (row: DeskRow, action: 'check-in' | 'complete' | 'no-show') => {
    setBusyId(row.id);
    setMsg('');
    const r = await call(`/bookings/organizations/${organizationId}/branches/${branchId}/${row.id}/${action}`, 'POST');
    setBusyId('');
    if (!r.ok) {
      setMsg('التغيير ما اتمش. حدّث الصفحة وجرب تاني، ولو الحالة اتغيرت من جهاز تاني هتلاقيها فوق.');
      await load();
      return;
    }
    setMsg(
      action === 'check-in'
        ? `اتسجل وصول ${row.name}.`
        : action === 'complete'
          ? `زيارة ${row.name} خلصت.`
          : `اتسجل إن ${row.name} ماحضرش.`,
    );
    await load();
    onChanged?.();
  };

  if (!data && error)
    return (
      <p className="error" data-queue-desk-error>
        {error}
      </p>
    );
  if (!data)
    return (
      <p className="note" data-queue-desk-loading>
        بنقرا طابور النهاردة…
      </p>
    );

  if (!data.enabled)
    return (
      <div className="manage-form" data-queue-desk-off>
        <div className="section-heading">
          <h2>الطابور الحي</h2>
          <span>مقفول</span>
        </div>
        <p className="hint">
          الطابور الحي مقفول للعيادة دي. إدارة ميعاد هي اللي بتفتحه من لوحة التحكم، ولما يتفتح هتلاقي هنا كل حجوزات النهاردة وحالتها،
          والمريض هيشوف دوره في صفحة متابعة حجزه.
        </p>
      </div>
    );

  const active = data.list.filter((row) => row.state === 'WAITING' || row.state === 'NOW');

  return (
    <div className="manage-form" data-queue-desk>
      <div className="section-heading">
        <h2>الطابور الحي</h2>
        <span>
          {arabicDigits(data.counts.waiting)} منتظر · {arabicDigits(data.counts.inProgress)} جاري · {arabicDigits(data.counts.done)} تم ·{' '}
          {arabicDigits(data.counts.noShow)} لم يحضر
        </span>
      </div>
      <p className="hint">
        كل حجوزات النهاردة في {data.branch.name}. اضغط «وصل» لما المريض يوصل، و«تم» لما الزيارة تخلص. الترتيب بيتحدّث لوحده على الشاشة وعلى
        موبايل المريض.
      </p>
      {msg && (
        <p className="manage-message" role="status">
          {msg}
        </p>
      )}
      {error && (
        <p className="error" role="status">
          {error}
        </p>
      )}
      {active.length === 0 ? (
        <p className="note" data-queue-desk-empty>
          مفيش حد في الطابور دلوقتي. أول حجز النهاردة هيظهر هنا أول ما ييجي وقته.
        </p>
      ) : (
        <ol className="queue-desk-list" data-queue-desk-list>
          {active.map((row) => (
            <li key={row.id} data-queue-desk-row={row.id} data-state={row.state}>
              <span className="queue-pos">{row.position === null ? '—' : arabicDigits(row.position)}</span>
              <span className="queue-desk-main">
                <strong>{row.name}</strong>
                <span className="hint">
                  {row.service}
                  {row.doctor ? ` · ${row.doctor}` : ''} · {timeOf(row.startsAt)} · {row.publicReference}
                </span>
              </span>
              <span className={row.state === 'NOW' ? 'chip on' : 'chip'}>{STATE_AR[row.state]}</span>
              <span className="inline-actions">
                {row.status === 'CONFIRMED' && (
                  <button type="button" className="btn btn-brand" disabled={busyId === row.id} onClick={() => void act(row, 'check-in')}>
                    وصل
                  </button>
                )}
                {row.status === 'CHECKED_IN' && (
                  <button
                    type="button"
                    className="btn btn-brand"
                    disabled={busyId === row.id}
                    onClick={() =>
                      confirm({
                        title: `تأكيد إن زيارة ${row.name} خلصت؟`,
                        description: 'الزيارة هتتقفل وتنزل في تقارير العيادة، ومش هترجع مفتوحة تاني.',
                        confirmLabel: 'أيوة، خلصت',
                        cancelLabel: 'سيبها',
                        onConfirm: () => act(row, 'complete'),
                      })
                    }
                  >
                    تم
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busyId === row.id}
                  onClick={() =>
                    confirm({
                      title: `تسجيل إن ${row.name} ماحضرش؟`,
                      description: 'الحجز هيتسجل غياب، ودوره هيمشي للي بعده.',
                      confirmLabel: 'أيوة، ماحضرش',
                      cancelLabel: 'سيبها',
                      danger: true,
                      onConfirm: () => act(row, 'no-show'),
                    })
                  }
                >
                  لم يحضر
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}
      {data.list.some((row) => row.state === 'DONE' || row.state === 'NO_SHOW') && (
        <details className="queue-desk-closed" data-queue-desk-closed>
          <summary>اللي خلص النهاردة ({arabicDigits(data.counts.done + data.counts.noShow)})</summary>
          <ul>
            {data.list
              .filter((row) => row.state === 'DONE' || row.state === 'NO_SHOW')
              .map((row) => (
                <li key={row.id} data-queue-desk-closed-row={row.id}>
                  {row.name} · {timeOf(row.startsAt)} · {STATE_AR[row.state]}
                </li>
              ))}
          </ul>
        </details>
      )}
      <p className="note">
        آخر تحديث {timeOf(data.updatedAt)} · بيتحدث كل {arabicDigits(REFRESH_MS / 1000)} ثانية ·{' '}
        <button type="button" className="btn btn-ghost" onClick={() => void load()}>
          تحديث دلوقتي
        </button>
      </p>
      {dialog}
    </div>
  );
}
