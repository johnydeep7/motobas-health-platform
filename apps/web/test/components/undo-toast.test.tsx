import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { UndoToast, useDeferredDelete } from '../../app/_components/UndoToast';

/** A stand-in for a row with a delete button, wired the way the photo strip is. */
function Harness({ onRun, onError }: { onRun: (id: string) => Promise<boolean>; onError: (m: string) => void }) {
  const { pending, ask, undo } = useDeferredDelete({ onRun, onError, seconds: 7 });
  return (
    <>
      <button type="button" onClick={() => ask('p1', 'الصورة')}>
        حذف
      </button>
      <span data-testid="state">{pending?.item === 'p1' ? 'waiting' : 'idle'}</span>
      <UndoToast pending={pending} onUndo={undo} />
    </>
  );
}

describe('a delete that waits', () => {
  it('sends nothing while the toast is up, and «تراجع» cancels it for good', async () => {
    vi.useFakeTimers();
    const onRun = vi.fn(async () => true);
    render(<Harness onRun={onRun} onError={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    expect(screen.getByTestId('state')).toHaveTextContent('waiting');
    expect(screen.getByRole('status')).toHaveTextContent('الصورة هيتشال بعد لحظات.');
    expect(onRun).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'تراجع' }));
    await act(async () => {
      vi.advanceTimersByTime(20000);
    });

    expect(screen.getByTestId('state')).toHaveTextContent('idle');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(onRun).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('sends it once the toast closes, and says so when the request fails', async () => {
    vi.useFakeTimers();
    const onRun = vi.fn(async () => false);
    const onError = vi.fn();
    render(<Harness onRun={onRun} onError={onError} />);

    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    await act(async () => {
      vi.advanceTimersByTime(7000);
    });

    expect(onRun).toHaveBeenCalledWith('p1');
    expect(onError).toHaveBeenCalledWith('مقدرناش ننفّذ الحذف. الحاجة لسه موجودة، جرّب تاني.');
    vi.useRealTimers();
  });

  it('leaves the record alone when the page goes away before the toast closes', async () => {
    vi.useFakeTimers();
    const onRun = vi.fn(async () => true);
    const view = render(<Harness onRun={onRun} onError={() => {}} />);

    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    view.unmount();
    await act(async () => {
      vi.advanceTimersByTime(20000);
    });

    expect(onRun).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
