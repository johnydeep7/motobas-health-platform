import { describe, expect, it } from 'vitest';
import { dayOptions, matching, suggestionsFor, withHay, type FilterValue } from '../../app/_lib/directory-filter';

/** Three places: one with two days of times, one with a single day, and one with nothing bookable at all. */
const places = withHay([
  {
    id: 'a',
    nameAr: 'عيادة النور',
    kind: 'CLINIC',
    specialtyAr: 'أسنان',
    villageNameAr: 'مطوبس',
    search: 'عيادة النور أسنان مطوبس',
    slotDays: ['2026-12-14', '2026-12-16'],
  },
  {
    id: 'b',
    nameAr: 'معمل التحاليل',
    kind: 'LAB',
    specialtyAr: 'تحاليل',
    villageNameAr: 'السعادة',
    search: 'معمل التحاليل تحاليل السعادة',
    slotDays: ['2026-12-14'],
  },
  {
    id: 'c',
    nameAr: 'صيدلية الشفاء',
    kind: 'PHARMACY',
    specialtyAr: 'صيدلية',
    villageNameAr: 'مطوبس',
    search: 'صيدلية الشفاء صيدلية مطوبس',
  },
]);

const value = (patch: Partial<FilterValue>): FilterValue => ({ kind: '', specialty: '', village: '', openOnly: false, q: '', ...patch });

describe('the directory day filter', () => {
  it('keeps only the places with a real time on the chosen day', () => {
    expect(matching(places, value({ day: '2026-12-16' })).map((p) => p.id)).toEqual(['a']);
    expect(matching(places, value({ day: '2026-12-14' })).map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('drops a place with no published times rather than keeping it as a maybe', () => {
    expect(matching(places, value({ day: '2026-12-14' })).map((p) => p.id)).not.toContain('c');
  });

  it('offers only the days that really hold a time, with how many places each leads to', () => {
    expect(dayOptions(places, value({}))).toEqual([
      { value: '2026-12-14', label: '2026-12-14', count: 2 },
      { value: '2026-12-16', label: '2026-12-16', count: 1 },
    ]);
  });

  it('counts a day with the other filters applied, so the number is what the visitor would actually see', () => {
    const villageOnly = dayOptions(places, value({ village: 'السعادة' }));
    expect(villageOnly).toEqual([{ value: '2026-12-14', label: '2026-12-14', count: 1 }]);
  });

  it('offers no days at all when nobody published a time', () => {
    expect(dayOptions(withHay([places[2]]), value({}))).toEqual([]);
  });
});

describe('the search box suggestions', () => {
  it('offers a speciality as a filter, not as a place name', () => {
    const [first] = suggestionsFor(places, 'أسن');
    expect(first.hint).toBe('تخصص');
    expect(first.patch).toEqual({ specialty: 'أسنان', q: '' });
  });

  it('offers a village as a filter', () => {
    const village = suggestionsFor(places, 'السعاد').find((s) => s.hint === 'قرية');
    expect(village?.patch).toEqual({ village: 'السعادة', q: '' });
  });

  it('offers a place by its own name as a link to that place, not as a search word', () => {
    const place = suggestionsFor(places, 'الشفاء').find((s) => s.hint === 'مكان');
    expect(place?.label).toBe('صيدلية الشفاء');
    // A clinic's name in a list is a door: tapping it opens the clinic rather than rewriting the search box.
    expect(place?.href).toBe('/directory/place/c');
  });

  it('does not offer a place whose name the visitor did not type', () => {
    // «أسنان» is a speciality; the dental clinic is a result, not a suggestion with the same word in its name.
    const labels = suggestionsFor(places, 'أسنان').map((s) => s.label);
    expect(labels).not.toContain('عيادة النور');
  });

  it('matches across the Arabic letter forms a visitor actually types', () => {
    // «اسنان» without the hamza still finds «أسنان», and «مطوبس» is the same village either way.
    expect(suggestionsFor(places, 'اسنان').some((s) => s.label === 'أسنان')).toBe(true);
  });

  it('offers nothing for a single letter, which would match half the town', () => {
    expect(suggestionsFor(places, 'ا')).toEqual([]);
  });

  it('never offers the same word twice', () => {
    const labels = suggestionsFor(places, 'مطوبس').map((s) => s.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});
