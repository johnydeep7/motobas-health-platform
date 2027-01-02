'use client';

import { useEffect } from 'react';

/**
 * One read, cancelled with the screen that started it.
 *
 * A panel in the staff or admin screen is mounted and dropped all day as the desk moves between sections. A read started
 * in an effect and left running lands on a component that is no longer there — and in a render test it lands after the
 * test has finished, where a relative URL has no base to resolve against, which fails a job whose every test passed.
 *
 * The shape this replaces, written once per panel, was four identical lines in every file:
 *
 *   const controller = new AbortController();
 *   void load(controller.signal);
 *   return () => controller.abort();
 *
 * A token-based duplication detector counts those four lines as one more copy each time, which is the detector doing its
 * job: the panels really were copying each other. The read is named here once instead, and a panel says
 * `useCancelledRead(load)`.
 *
 * `load` must take the signal and answer a cancelled call by writing nothing: `apiClient` returns
 * `{ ok: false, status: 0, data: { code: 'ABORTED' } }` for one, so a caller that checks `ok` needs no second path.
 */
export function useCancelledRead(load: (signal: AbortSignal) => void | Promise<void>): void {
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
}
