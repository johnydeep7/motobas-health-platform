import { describe, expect, it } from 'vitest';
import { filterListings, hoursSummary, sourceLabel } from '../../app/_lib/directory-admin';

const listing = (
  over: Partial<{
    nameAr: string;
    specialtyAr: string;
    villageNameAr: string;
    addressText: string | null;
    phone: string | null;
    kind: string;
    verificationStatus: string;
    isPublished: boolean;
  }> = {},
) => ({
  nameAr: 'عيادة النور',
  specialtyAr: 'أسنان',
  villageNameAr: 'مطوبس',
  addressText: 'شارع الجمهورية',
  phone: '01000000000',
  kind: 'CLINIC',
  verificationStatus: 'UNVERIFIED',
  isPublished: true,
  ...over,
});

describe('filterListings', () => {
  const rows = [
    listing(),
    listing({
      nameAr: 'صيدلية الشفاء',
      specialtyAr: 'صيدلية',
      villageNameAr: 'الروس',
      addressText: 'شارع السوق',
      phone: '01111111111',
      verificationStatus: 'VERIFIED',
    }),
    listing({
      nameAr: 'معمل التحاليل',
      specialtyAr: 'معمل',
      villageNameAr: 'برمبال',
      addressText: null,
      phone: null,
      verificationStatus: 'REJECTED',
    }),
  ];

  it('keeps everything when the filter is empty', () => {
    expect(filterListings(rows, { q: '', status: 'ALL' })).toHaveLength(3);
  });

  it('filters by status', () => {
    expect(filterListings(rows, { q: '', status: 'VERIFIED' }).map((r) => r.nameAr)).toEqual(['صيدلية الشفاء']);
    expect(filterListings(rows, { q: '', status: 'UNVERIFIED' }).map((r) => r.nameAr)).toEqual(['عيادة النور']);
  });

  it('searches the name, specialty, village, address and phone', () => {
    expect(filterListings(rows, { q: 'صيدلية', status: 'ALL' }).map((r) => r.nameAr)).toEqual(['صيدلية الشفاء']);
    expect(filterListings(rows, { q: 'برمبال', status: 'ALL' }).map((r) => r.nameAr)).toEqual(['معمل التحاليل']);
    expect(filterListings(rows, { q: 'السوق', status: 'ALL' }).map((r) => r.nameAr)).toEqual(['صيدلية الشفاء']);
    expect(filterListings(rows, { q: 'الجمهورية', status: 'ALL' }).map((r) => r.nameAr)).toEqual(['عيادة النور']);
    expect(filterListings(rows, { q: '01111111111', status: 'ALL' }).map((r) => r.nameAr)).toEqual(['صيدلية الشفاء']);
  });

  it('combines the search with the status, and tolerates a row with no address or phone', () => {
    expect(filterListings(rows, { q: 'عيادة', status: 'VERIFIED' })).toHaveLength(0);
    expect(filterListings(rows, { q: '   ', status: 'ALL' })).toHaveLength(3);
  });

  it('splits the online switch from the review status, and reads a row without the field as visible', () => {
    const mixed = [
      listing({ nameAr: 'ظاهرة ومتأكد منها', verificationStatus: 'VERIFIED', isPublished: true }),
      listing({ nameAr: 'ظاهرة ولسه مش متأكد', verificationStatus: 'UNVERIFIED', isPublished: true }),
      listing({ nameAr: 'مقفولة ومتأكد منها', verificationStatus: 'VERIFIED', isPublished: false }),
    ];
    expect(filterListings(mixed, { q: '', status: 'ALL', visible: 'ON' }).map((r) => r.nameAr)).toEqual([
      'ظاهرة ومتأكد منها',
      'ظاهرة ولسه مش متأكد',
    ]);
    expect(filterListings(mixed, { q: '', status: 'ALL', visible: 'OFF' }).map((r) => r.nameAr)).toEqual(['مقفولة ومتأكد منها']);
    expect(filterListings(mixed, { q: '', status: 'VERIFIED', visible: 'OFF' }).map((r) => r.nameAr)).toEqual(['مقفولة ومتأكد منها']);
    const { isPublished: _drop, ...withoutField } = listing({ nameAr: 'من غير الحقل' });
    expect(filterListings([withoutField], { q: '', status: 'ALL', visible: 'ON' })).toHaveLength(1);
    expect(filterListings([withoutField], { q: '', status: 'ALL', visible: 'OFF' })).toHaveLength(0);
  });
});

describe('hoursSummary', () => {
  it('says the hours are not published rather than showing a blank week', () => {
    expect(hoursSummary(null)).toBe('المواعيد مش منشورة');
    expect(hoursSummary({ note: null, checkedAt: null, days: [] })).toBe('المواعيد مش منشورة');
  });

  it('prints the days that are known, marks a closed day, and leaves unknown days out', () => {
    const text = hoursSummary({
      note: null,
      checkedAt: null,
      days: [
        {
          weekday: 0,
          closed: false,
          windows: [
            { opensAt: '09:00', closesAt: '14:00' },
            { opensAt: '17:00', closesAt: '22:00' },
          ],
        },
        { weekday: 1, closed: true, windows: [] },
        { weekday: 2, closed: false, windows: [] },
        { weekday: 3, closed: false, windows: [{ opensAt: '08:00', closesAt: '01:00', endsNextDay: true }] },
      ],
    });
    expect(text).toBe('الأحد 09:00-14:00, 17:00-22:00 · الاثنين مقفول · الأربعاء 08:00-01:00 (+1)');
  });
});

describe('sourceLabel', () => {
  it('reads a source as the site it came from, not as its percent-encoded address', () => {
    expect(sourceLabel('https://eg.shewaya.com/listing/%D8%AF-%D8%AD%D8%B3%D8%A7%D9%85')).toBe('eg.shewaya.com');
    expect(sourceLabel('https://www.yellowpages.com.eg/ar/profile/%D8%AF-%D8%AD%D8%B3%D8%A7%D9%85/620797')).toBe('yellowpages.com.eg');
  });

  it('keeps a short readable slug, and drops an id or a long encoded tail', () => {
    expect(sourceLabel('https://www.facebook.com/motobas-clinic')).toBe('facebook.com/motobas-clinic');
    expect(sourceLabel('https://maps.google.com/maps/place/31.30,30.60')).toBe('maps.google.com');
    expect(sourceLabel('https://example.com/123456789012345678901234')).toBe('example.com');
  });

  it('prints something rather than nothing when the address is not a URL', () => {
    expect(sourceLabel('مصدر على ورق')).toBe('مصدر على ورق');
  });
});
