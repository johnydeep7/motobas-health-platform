'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type PendingDelete<T = string> = { item: T; label: string } | null;

/**
 * A delete that waits a few seconds before it is sent, so «تراجع» cancels work that never happened
 * rather than asking the server to restore something. Three rules the owner set:
 *  - leaving the page before the toast closes leaves the record alone, because the timer dies with the page;
 *  - the row stays on the page, marked as waiting, so nobody reloads and finds it back;
 *  - a request that fails when it finally goes is reported, not swallowed after the toast is gone.
 */
export function useDeferredDelete<T = string>({
  onRun,
  onError,
  seconds = 7,
}: {
  onRun: (item: T) => Promise<boolean>;
  onError: (message: string) => void;
  seconds?: number;
}) {
  const [pending, setPending] = useState<PendingDelete<T>>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const ask = useCallback(
    (item: T, label: string) => {
      clear();
      setPending({ item, label });
      timer.current = setTimeout(() => {
        timer.current = null;
        setPending(null);
        void (async () => {
          const ok = await onRun(item);
          if (!ok) onError('مقدرناش ننفّذ الحذف. الحاجة لسه موجودة، جرّب تاني.');
        })();
      }, seconds * 1000);
    },
    [clear, onError, onRun, seconds],
  );

  const undo = useCallback(() => {
    clear();
    setPending(null);
  }, [clear]);

  // Unmounting before the toast closes means nothing was sent: the timer never fires.
  useEffect(() => clear, [clear]);

  return { pending, ask, undo };
}

/** The toast itself: one line, one way out, and it disappears when the delete goes through. */
export function UndoToast({ pending, onUndo }: { pending: PendingDelete<unknown>; onUndo: () => void }) {
  if (!pending) return null;
  return (
    <div className="undo-toast" role="status">
      <span>{pending.label} هيتشال بعد لحظات.</span>
      <button type="button" onClick={onUndo}>
        تراجع
      </button>
    </div>
  );
}
