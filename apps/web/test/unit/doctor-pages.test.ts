import { afterEach, describe, expect, it, vi } from 'vitest';
import { listDoctorPages } from '../../app/_lib/facility-data';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * The list the sitemap builds the doctor pages from.
 *
 * It is deliberately thin: an id and nothing else. The API answers the same shape the facility list answers, and a row
 * without an id is dropped here rather than turned into a link to nowhere.
 */
describe('the doctor pages the sitemap lists', () => {
  it('keeps the ids and drops a row that carries none', async () => {
    mockFetch((url) =>
      url.endsWith('/directory/doctor-pages') ? { body: { count: 3, items: [{ id: 'd1' }, {}, { id: 'd2' }] } } : undefined,
    );
    expect(await listDoctorPages()).toEqual([{ id: 'd1' }, { id: 'd2' }]);
  });

  it('answers an empty list rather than failing the whole sitemap', async () => {
    mockFetch((url) => (url.endsWith('/directory/doctor-pages') ? { status: 503, body: {} } : undefined));
    expect(await listDoctorPages()).toEqual([]);
  });
});
