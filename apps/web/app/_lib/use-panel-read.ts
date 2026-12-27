'use client';

import { useCallback, useRef, useState } from 'react';
import { useCancelledRead } from './use-cancelled-read';

/** What a panel's call answers. `status` is only read by the screens that tell a dead session from an empty one. */
export type PanelResult = { ok: boolean; status?: number; data: unknown };

/** The call a panel is handed: the path it asks for, and the signal that cancels the read with the screen. */
export type PanelCall = (path: string, method?: string, body?: unknown, signal?: AbortSignal) => Promise<PanelResult>;

/**
 * A panel's one read, and the two things every panel does with it.
 *
 * Each settings screen was written the same way: four state hooks, then a `load` that turns the spinner on, asks for
 * one path, turns it off, and shows the same sentence when the answer is not ok. Six screens in a row meant six copies
 * of that shape, which the duplication gate counted as copies — correctly, because they were.
 *
 * So the shape lives here once. A screen names the path, says what to do with the answer, and gets its spinner back:
 *
 *   const { load, busy } = usePanelRead<Settings>(call, '/manage/homepage', (data) => setForm(data), 'مقدرتش أجيب إعدادات الرئيسية. جرّب تحديث الصفحة.', setErr);
 *
 * `call` and `apply` are held in refs because both are new functions on every render of the panel around them: a read
 * that followed either would run again after every save and wipe what he had typed. The read follows the path only.
 */
export function usePanelRead<T>(
  call: PanelCall,
  path: string,
  apply: (data: T) => void,
  failedAr: string,
  onFail?: (text: string) => void,
  onStart?: () => void,
): { load: (signal?: AbortSignal) => Promise<void>; busy: boolean; setBusy: (busy: boolean) => void } {
  const [busy, setBusy] = useState(true);
  const callRef = useRef(call);
  callRef.current = call;
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const failRef = useRef(onFail);
  failRef.current = onFail;
  const startRef = useRef(onStart);
  startRef.current = onStart;

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      startRef.current?.();
      const r = await callRef.current(path, 'GET', undefined, signal);
      if (signal?.aborted) return;
      setBusy(false);
      if (!r.ok) {
        failRef.current?.(failedAr);
        return;
      }
      applyRef.current(r.data as T);
    },
    [path, failedAr],
  );

  useCancelledRead(load);

  return { load, busy, setBusy };
}
