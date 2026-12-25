import { describe, expect, it } from 'vitest';
import { dayHoursText, windowLabel } from '../../../../apps/mobile/src/place';

/**
 * How a day's opening hours read in the app.
 *
 * The app had no tests at all, and this is the function a patient reads on a place page: a clinic with a morning and an
 * evening period must show both, not one span from the first opening to the last closing. The four shapes below are the
 * four the API can send.
 */
const hours = (
  days: Array<{ weekday: number; closed?: boolean; windows: Array<{ opensAt: string; closesAt: string; endsNextDay?: boolean }> }>,
) => ({ days, note: null, checkedAt: null }) as unknown as Parameters<typeof dayHoursText>[0];

describe('the app reads a day of opening hours', () => {
  it('says both periods of a day that has two, in order, with the word between the times', () => {
    const two = hours([
      {
        weekday: 0,
        windows: [
          { opensAt: '10:00', closesAt: '14:00' },
          { opensAt: '17:00', closesAt: '21:00' },
        ],
      },
    ]);
    expect(dayHoursText(two, 0)).toBe('١٠:٠٠ ص إلى ٢:٠٠ م، ٥:٠٠ م إلى ٩:٠٠ م');
  });

  it('says the one period of a day that has one', () => {
    const one = hours([{ weekday: 1, windows: [{ opensAt: '09:30', closesAt: '13:00' }] }]);
    expect(dayHoursText(one, 1)).toBe('٩:٣٠ ص إلى ١:٠٠ م');
  });

  it('says a closed day is closed, not empty', () => {
    const closed = hours([{ weekday: 5, closed: true, windows: [] }]);
    expect(dayHoursText(closed, 5)).toBe('مقفول');
  });

  it('says a period that runs past midnight, so nobody reads it as a typo', () => {
    const late = hours([{ weekday: 3, windows: [{ opensAt: '20:00', closesAt: '01:00', endsNextDay: true }] }]);
    expect(dayHoursText(late, 3)).toBe('٨:٠٠ م إلى ١:٠٠ ص (بعد نص الليل)');
    expect(windowLabel({ opensAt: '20:00', closesAt: '01:00', endsNextDay: true })).toContain('(بعد نص الليل)');
  });

  it('says a day nobody published is unknown, rather than pretending it is closed', () => {
    const unknown = hours([{ weekday: 2, windows: [] }]);
    expect(dayHoursText(unknown, 2)).toBe('مش معروف');
    expect(dayHoursText(unknown, 6)).toBe('مش معروف');
  });
});
