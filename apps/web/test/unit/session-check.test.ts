import { afterEach, describe, expect, it, vi } from 'vitest';
import { SESSION_CHECK_MS, checkSession } from '../../app/_lib/session-check';

/**
 * The deadline under every staff door's session check. What matters is the one thing that used to go wrong: a request
 * that never answers must still end the waiting, and a slow answer must still count when it arrives.
 */
afterEach(() => {
  vi.useRealTimers();
});

describe('the session check and its deadline', () => {
  it('takes the answer when it comes, and never fires the deadline', async () => {
    vi.useFakeTimers();
    const onAnswer = vi.fn();
    const onDeadline = vi.fn();
    const onSettled = vi.fn();
    checkSession(Promise.resolve({ ok: true }), { onAnswer, onDeadline, onSettled });

    await vi.advanceTimersByTimeAsync(0);
    expect(onAnswer).toHaveBeenCalledWith({ ok: true });
    expect(onSettled).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(SESSION_CHECK_MS + 1);
    expect(onDeadline).not.toHaveBeenCalled();
  });

  it('opens the door at the deadline when the request never answers', async () => {
    vi.useFakeTimers();
    const onAnswer = vi.fn();
    const onDeadline = vi.fn();
    const onSettled = vi.fn();
    checkSession(new Promise(() => {}), { onAnswer, onDeadline, onSettled });

    await vi.advanceTimersByTimeAsync(SESSION_CHECK_MS - 1);
    expect(onDeadline).not.toHaveBeenCalled();
    expect(onSettled).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(onDeadline).toHaveBeenCalledTimes(1);
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('still takes a slow answer that arrives after the deadline', async () => {
    vi.useFakeTimers();
    let release: (value: { ok: boolean }) => void = () => {};
    const onAnswer = vi.fn();
    const onSettled = vi.fn();
    checkSession(
      new Promise<{ ok: boolean }>((resolve) => {
        release = resolve;
      }),
      { onAnswer, onSettled },
    );

    await vi.advanceTimersByTimeAsync(SESSION_CHECK_MS);
    expect(onSettled).toHaveBeenCalledTimes(1);

    release({ ok: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(onAnswer).toHaveBeenCalledWith({ ok: true });
  });

  it('settles on a failed request instead of leaving the door waiting', async () => {
    vi.useFakeTimers();
    const onAnswer = vi.fn();
    const onSettled = vi.fn();
    checkSession(Promise.reject(new Error('offline')), { onAnswer, onSettled });

    await vi.advanceTimersByTimeAsync(0);
    expect(onAnswer).not.toHaveBeenCalled();
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('says nothing at all once the page that asked has gone', async () => {
    vi.useFakeTimers();
    const onAnswer = vi.fn();
    const onDeadline = vi.fn();
    const onSettled = vi.fn();
    const stop = checkSession(new Promise(() => {}), { onAnswer, onDeadline, onSettled });
    stop();

    await vi.advanceTimersByTimeAsync(SESSION_CHECK_MS + 1);
    expect(onDeadline).not.toHaveBeenCalled();
    expect(onSettled).not.toHaveBeenCalled();
  });
});
