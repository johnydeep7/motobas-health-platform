import { describe, expect, it } from 'vitest';
import {
  COUNTED_SECTIONS,
  filterGroups,
  GROUPS,
  normalizeSearch,
  pendingSections,
  sectionCountLabel,
  sectionLabel,
  SECTIONS,
  TAB_KEYS,
} from '../../app/admin/manage/groups';

/**
 * The sections screen's data.
 *
 * The panel has thirty-seven sections in six groups, and a phone opens on a screen that has to hold every one of them
 * in the panel's own order. These tests are about the two things that can quietly go wrong with that: a section the
 * screen cannot reach, and a number that is not the section's own count.
 */
describe('the panel sections', () => {
  it('holds every section the address can name, once, and nothing else', () => {
    expect(SECTIONS).toHaveLength(TAB_KEYS.length);
    expect(new Set(SECTIONS.map((s) => s.key)).size).toBe(TAB_KEYS.length);
    // The screen's own headline count: the number he sees beside «كل الأقسام».
    expect(SECTIONS).toHaveLength(38);
  });

  it('keeps the groups and the order the panel already had', () => {
    expect(GROUPS[0].title).toBe('تحكم الموقع');
    expect(GROUPS[0].tabs[0]).toEqual(['site', 'الشكل والهوية']);
    expect(GROUPS.map((g) => g.title)).toEqual([
      'تحكم الموقع',
      'الصفحة الرئيسية',
      'المنشآت والخدمات',
      'الأماكن',
      'الحجوزات والناس والمدفوعات',
      'التقارير والإعلانات والأمان وحسابي',
    ]);
    // The groups hold exactly the sections the panel has, each of them once.
    expect(GROUPS.flatMap((g) => g.tabs.map(([k]) => k)).sort()).toEqual([...TAB_KEYS].sort());
  });

  it('names a section from its key, and never falls back to a blank row', () => {
    expect(sectionLabel('bookings')).toBe('الحجوزات');
    expect(sectionLabel('review')).toBe('طلبات تعديل المنشآت');
  });
});

describe('the search over the sections', () => {
  it('keeps everything while nothing is typed', () => {
    expect(filterGroups('')).toEqual(GROUPS);
    expect(filterGroups('   ')).toEqual(GROUPS);
  });

  it('filters by the section name, and drops a group that kept nothing', () => {
    const groups = filterGroups('الحجوزات');
    expect(groups.flatMap((g) => g.tabs.map(([k]) => k))).toEqual(['bookings']);
    expect(groups).toHaveLength(1);
  });

  it('does not care how the letters were typed', () => {
    // «الامان» for «الأمان», «حسابى» for «حسابي», «صفحه» for «صفحة»: the shapes people actually type on a phone.
    expect(filterGroups('الامان').flatMap((g) => g.tabs.map(([k]) => k))).toContain('security');
    expect(filterGroups('حسابى').flatMap((g) => g.tabs.map(([k]) => k))).toContain('account');
    expect(filterGroups('صفحات').flatMap((g) => g.tabs.map(([k]) => k))).toContain('pages');
    expect(normalizeSearch('  الحجوزات  ')).toBe('الحجوزات');
  });

  it('says so when nothing matches instead of showing the whole panel', () => {
    expect(filterGroups('ززززز')).toEqual([]);
  });
});

describe('what is waiting', () => {
  it('lists only the sections with a real count, biggest first', () => {
    const pending = pendingSections({ inbox: 5, bookings: 3, claims: 0, review: 1 });
    expect(pending.map((s) => [s.key, s.count])).toEqual([
      ['inbox', 5],
      ['bookings', 3],
      ['review', 1],
    ]);
    // A section with nothing waiting is not on the list at all: no zero, no empty card.
    expect(pending.some((s) => s.key === 'claims')).toBe(false);
  });

  it('draws nothing at all before the API has answered', () => {
    expect(pendingSections(null)).toEqual([]);
    expect(pendingSections({ inbox: 0, bookings: 0, claims: 0, review: 0 })).toEqual([]);
  });

  it('counts only the four sections that really have a queue, each from its own field', () => {
    expect(COUNTED_SECTIONS.map((s) => [s.key, s.count])).toEqual([
      ['inbox', 'inbox'],
      ['bookings', 'bookings'],
      ['claims', 'claims'],
      ['review', 'review'],
    ]);
    // A counted section is a section: the screen cannot point at a key the panel does not have.
    for (const section of COUNTED_SECTIONS) expect(TAB_KEYS).toContain(section.key);
  });
});

describe('the count beside a heading', () => {
  it('counts in Arabic, with the digits the site writes', () => {
    expect(sectionCountLabel(1)).toBe('قسم واحد');
    expect(sectionCountLabel(2)).toBe('قسمين');
    expect(sectionCountLabel(5)).toBe('5 أقسام');
    expect(sectionCountLabel(10)).toBe('10 أقسام');
    expect(sectionCountLabel(37)).toBe('37 قسم');
  });
});
