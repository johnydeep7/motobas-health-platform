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
    const morning = { opensAt: '10:00', closesAt: '14:00' };
    const evening = { opensAt: '17:00', closesAt: '21:00' };
    const two = hours([{ weekday: 0, windows: [morning, evening] }]);
    const text = dayHoursText(two, 0);
    // Both periods, not one span from the first opening to the last closing.
    expect(text).toBe(`${windowLabel(morning)}، ${windowLabel(evening)}`);
    expect(text).toContain('، ');
    expect(text.split(' إلى ').length).toBe(3);
    expect(text).not.toContain('10:00');
  });

  it('says the one period of a day that has one', () => {
    const only = { opensAt: '09:30', closesAt: '13:00' };
    const one = hours([{ weekday: 1, windows: [only] }]);
    expect(dayHoursText(one, 1)).toBe(windowLabel(only));
    expect(dayHoursText(one, 1)).not.toContain('، ');
  });

  it('says a closed day is closed, not empty', () => {
    const closed = hours([{ weekday: 5, closed: true, windows: [] }]);
    expect(dayHoursText(closed, 5)).toBe('مقفول');
  });

  it('says a period that runs past midnight, so nobody reads it as a typo', () => {
    const late = { opensAt: '20:00', closesAt: '01:00', endsNextDay: true };
    const lateDay = hours([{ weekday: 3, windows: [late] }]);
    expect(dayHoursText(lateDay, 3)).toBe(windowLabel(late));
    expect(dayHoursText(lateDay, 3).endsWith('(بعد نص الليل)')).toBe(true);
  });

  it('says a day nobody published is unknown, rather than pretending it is closed', () => {
    const unknown = hours([{ weekday: 2, windows: [] }]);
    expect(dayHoursText(unknown, 2)).toBe('مش معروف');
    expect(dayHoursText(unknown, 6)).toBe('مش معروف');
  });
});
