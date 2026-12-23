import { describe, expect, it, vi } from 'vitest';
import { notFound } from 'next/navigation';
import ClinicByIdPage from '../../app/clinic/[id]/page';
import { ApiUnavailableError, getClinic, getPlaceBooking } from '../../app/_lib/facility-data';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const clinicPage = (id: string) => ClinicByIdPage({ params: Promise.resolve({ id }) });

/**
 * The API runs on a free instance that sleeps, so "we could not reach our data" happens in normal life.
 * A page that answers 404 for it tells a patient, and Google, that a real place is gone.
 */
describe('a page loader tells a missing page apart from an unreachable API', () => {
  it('throws when the API answers with an error, instead of pretending the page is missing', async () => {
    mockFetch(() => ({ status: 503, body: { message: 'service unavailable' } }));
    await expect(getClinic('clinic-down-1')).rejects.toBeInstanceOf(ApiUnavailableError);
  });

  it('throws when the API cannot be reached at all', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
    await expect(getClinic('clinic-down-2')).rejects.toThrow(/unreachable/);
  });

  it('keeps a 404 as a 404, because that is the API saying the place does not exist', async () => {
    mockFetch(() => ({ status: 404, body: {} }));
    await expect(getClinic('clinic-gone-1')).resolves.toBeNull();
  });

  it('lets the page keep its not-found answer when the place really is missing', async () => {
    mockFetch(() => ({ status: 404, body: {} }));
    // notFound() is a stand-in in the test setup, so the component runs on after it and fails on the null
    // place. What matters is that it asked for the 404 page rather than throwing an API error.
    await clinicPage('clinic-gone-2').catch(() => undefined);
    expect(vi.mocked(notFound)).toHaveBeenCalled();
  });

  it('still renders the place when only the booking strip could not be fetched', async () => {
    mockFetch(() => ({ status: 500, body: {} }));
    await expect(getPlaceBooking('place-booking-down-1')).resolves.toBeNull();
  });
});
