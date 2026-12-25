import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../../app/healthz/route';

/**
 * What Render's health check is allowed to cost.
 *
 * Render polls a running instance every few seconds, and the probe used to go through the API, which queried the
 * database on every poll. That held the Neon compute awake around the clock and spent the free monthly allowance on
 * health checks alone (owner decision, 2026-12-25). The database check lives at /api/v1/health, which is called after
 * every deploy and hourly by the post-cutover watch.
 */
describe('GET /healthz', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('answers 200 and touches neither the API nor the database', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
