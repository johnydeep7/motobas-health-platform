import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearMemo, memoRead, NEAR_STATIC_TTL_MS } from '../../app/_lib/ttl-cache';

afterEach(() => {
  clearMemo();
  vi.useRealTimers();
});

describe('memoRead', () => {
  it('answers a second read inside the window without calling the API again', async () => {
    const load = vi.fn(async () => 'first');
    expect(await memoRead('k', load)).toBe('first');
    expect(await memoRead('k', load)).toBe('first');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('asks again once the minute is over', async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => 'value');
    await memoRead('k', load);
    vi.advanceTimersByTime(NEAR_STATIC_TTL_MS + 1);
    await memoRead('k', load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('keeps one read per key', async () => {
    const load = vi.fn(async () => 'value');
    await memoRead('features', load);
    await memoRead('villages', load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not remember a failed read, so the next visitor asks again', async () => {
    const failing = vi.fn(async () => {
      throw new Error('api down');
    });
    await expect(memoRead('k', failing)).rejects.toThrow('api down');
    const working = vi.fn(async () => 'recovered');
    expect(await memoRead('k', working)).toBe('recovered');
    expect(failing).toHaveBeenCalledTimes(1);
    expect(working).toHaveBeenCalledTimes(1);
  });

  it('shares one call between two reads that arrive together', async () => {
    let release: (value: string) => void = () => {};
    const load = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          release = resolve;
        }),
    );
    const first = memoRead('k', load);
    const second = memoRead('k', load);
    release('together');
    expect(await first).toBe('together');
    expect(await second).toBe('together');
    expect(load).toHaveBeenCalledTimes(1);
  });
});
