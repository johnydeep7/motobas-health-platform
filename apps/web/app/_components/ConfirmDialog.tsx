'use client';

import * as AlertDialog from '@radix-ui/react-alert-dialog';

/**
 * A confirmation the keyboard and a screen reader both understand: focus goes into the box and stays
 * there, Escape cancels, and the choice is announced as a dialog with a title and a description.
 * It replaces window.confirm, which drops a browser-chrome box with the site's address in it onto an
 * Arabic page. The look is ours; only the behaviour comes from Radix.
 */
export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'أيوة',
  cancelLabel = 'إلغاء',
  danger,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="confirm-overlay" />
        <AlertDialog.Content className="confirm-box">
          <AlertDialog.Title className="confirm-title">{title}</AlertDialog.Title>
          {description ? <AlertDialog.Description className="confirm-desc">{description}</AlertDialog.Description> : null}
          <div className="confirm-actions">
            <AlertDialog.Cancel asChild>
              <button type="button" className="btn btn-ghost">
                {cancelLabel}
              </button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <button type="button" className={danger ? 'btn btn-danger' : 'btn btn-accent'} onClick={onConfirm}>
                {confirmLabel}
              </button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
