'use client';

import { useCallback, useState, type ReactNode } from 'react';
import ConfirmDialog from '../_components/ConfirmDialog';

/**
 * A confirmation a screen can actually be tested through.
 *
 * Every panel used to ask with `window.confirm`. A person clicking by hand saw a box and answered it; an automated
 * browser dismisses that box without telling anyone, so the handler returned on its first line and the button did
 * nothing at all — no request, no message, no change. A button that cannot be driven by a test is a button nobody can
 * check, and the actions behind these questions are the ones that change a patient's state: cancelling a booking,
 * recording a no-show, closing a visit, cutting off a member's access.
 *
 * So the question is drawn by the page (`ConfirmDialog`, focus-trapped and announced), and this hook keeps the code at
 * each call site as short as the old one-liner:
 *
 *   const { confirm, dialog } = useConfirm();
 *   onClick={() => confirm({ title: '...', danger: true, onConfirm: () => void act(row, 'cancel') })}
 *   ...
 *   {dialog}
 *
 * Asking is not doing: `onConfirm` only runs when the person says yes, and the dialog closes before it runs so the
 * action cannot be repeated by a double press.
 */
export type ConfirmAsk = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
};

export function useConfirm(): { confirm: (ask: ConfirmAsk) => void; dialog: ReactNode } {
  const [ask, setAsk] = useState<ConfirmAsk | null>(null);
  const confirm = useCallback((next: ConfirmAsk) => setAsk(next), []);
  const dialog = (
    <ConfirmDialog
      open={ask !== null}
      danger={ask?.danger}
      title={ask?.title ?? ''}
      description={ask?.description}
      confirmLabel={ask?.confirmLabel}
      cancelLabel={ask?.cancelLabel}
      onConfirm={() => {
        const run = ask?.onConfirm;
        setAsk(null);
        void run?.();
      }}
      onCancel={() => setAsk(null)}
    />
  );
  return { confirm, dialog };
}
