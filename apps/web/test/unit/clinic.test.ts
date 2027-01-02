import { describe, expect, it } from 'vitest';
import {
  WEEKDAYS_AR,
  addressMapLink,
  blockLabel,
  cairoWeekday,
  formatClock,
  hoursForDay,
  joinAddress,
  mapLink,
  osmEmbedUrl,
  phoneIsMobile,
  phoneLocal,
  phoneTel,
  phoneWa,
  whatsappShareLink,
} from '../../app/_lib/clinic';

describe('formatClock', () => {
  it('shows a morning time in Arabic-Indic digits, the way the rest of the site prints a number', () => {
    expect(formatClock('09:05')).toBe('٩:٠٥ ص');
  });

  it('shows an afternoon time with the evening marker', () => {
    expect(formatClock('14:30')).toBe('٢:٣٠ م');
  });

  it('treats midnight as 12 and noon as 12', () => {
    expect(formatClock('00:15')).toBe('١٢:١٥ ص');
    expect(formatClock('12:00')).toBe('١٢:٠٠ م');
  });

  it('pads the minutes to two digits', () => {
    expect(formatClock('13:5')).toBe('١:٠٥ م');
  });

  it('hands back anything it cannot read unchanged', () => {
    expect(formatClock('مش متاح')).toBe('مش متاح');
    expect(formatClock('')).toBe('');
  });
});

describe('blockLabel', () => {
  it('puts a word between the two times so right-to-left text keeps the order', () => {
    expect(blockLabel({ opensAt: '10:00', closesAt: '14:00' })).toBe('١٠:٠٠ ص إلى ٢:٠٠ م');
  });
});

describe('hoursForDay', () => {
  const hours = [
    { weekday: 0, opensAt: '09:00', closesAt: '13:00' },
    { weekday: 2, opensAt: '17:00', closesAt: '21:00' },
    { weekday: 2, opensAt: '09:00', closesAt: '12:00' },
  ];

  it('returns only the blocks of the asked weekday', () => {
    expect(hoursForDay(hours, 2)).toEqual([
      { weekday: 2, opensAt: '17:00', closesAt: '21:00' },
      { weekday: 2, opensAt: '09:00', closesAt: '12:00' },
    ]);
  });

  it('returns an empty list for a day the clinic did not publish', () => {
    expect(hoursForDay(hours, 5)).toEqual([]);
  });

  it('keeps the order the clinic entered the blocks in', () => {
    expect(hoursForDay(hours, 2).map((h) => h.opensAt)).toEqual(['17:00', '09:00']);
  });
});

describe('cairoWeekday', () => {
  it('counts from Sunday, the first day of the Arabic week', () => {
    // 2026-12-06 was a Sunday, 2026-12-07 a Monday.
    expect(cairoWeekday(new Date('2026-12-06T09:00:00+02:00'))).toBe(0);
    expect(cairoWeekday(new Date('2026-12-07T09:00:00+02:00'))).toBe(1);
  });

  it('follows Cairo time, not the device time, across midnight', () => {
    // 22:30 UTC on a Saturday is already 00:30 on Sunday in Cairo.
    expect(cairoWeekday(new Date('2026-12-05T22:30:00Z'))).toBe(0);
    expect(WEEKDAYS_AR[cairoWeekday(new Date('2026-12-05T22:30:00Z'))]).toBe('الأحد');
  });
});

describe('map links', () => {
  it('builds an OpenStreetMap embed around the point', () => {
    const url = osmEmbedUrl(31.2456, 30.5234);
    expect(url.startsWith('https://www.openstreetmap.org/export/embed.html?bbox=')).toBe(true);
    expect(url).toContain('marker=31.2456%2C30.5234');
    // bbox is left,bottom,right,top as lng,lat with a small window around the point
    expect(url).toContain('bbox=30.51740%2C31.24160%2C30.52940%2C31.24960');
  });

  it('opens the exact point in the visitor map app', () => {
    expect(mapLink(31.2456, 30.5234)).toBe('https://www.google.com/maps/dir/?api=1&destination=31.2456%2C30.5234');
  });

  it('searches by the address text when there is no point', () => {
    const url = addressMapLink('معمل الشرق', 'شارع الجمهورية', 'مطوبس');
    expect(url.startsWith('https://www.google.com/maps/dir/?api=1&destination=')).toBe(true);
    expect(decodeURIComponent(url.split('destination=')[1])).toBe('معمل الشرق شارع الجمهورية مطوبس مطوبس');
  });

  it('encodes shared text for WhatsApp', () => {
    expect(whatsappShareLink('عيادة أ ب')).toBe('https://wa.me/?text=' + encodeURIComponent('عيادة أ ب'));
  });
});

describe('phone helpers', () => {
  it('turns the international form into the local 01 number people dial', () => {
    expect(phoneLocal('+201004419520')).toBe('01004419520');
    expect(phoneLocal('201004419520')).toBe('01004419520');
    expect(phoneLocal('00201004419520')).toBe('01004419520');
  });

  it('keeps a number that is already local', () => {
    expect(phoneLocal('01004419520')).toBe('01004419520');
    expect(phoneLocal('0100 441 9520')).toBe('01004419520');
  });

  it('builds a dialable tel link from either stored form', () => {
    expect(phoneTel('01004419520')).toBe('tel:+201004419520');
    expect(phoneTel('+201004419520')).toBe('tel:+201004419520');
  });

  it('builds the WhatsApp link the same way', () => {
    expect(phoneWa('01004419520')).toBe('https://wa.me/201004419520');
  });

  it('recognizes the four Egyptian mobile prefixes only', () => {
    expect(phoneIsMobile('01004419520')).toBe(true);
    expect(phoneIsMobile('01104419520')).toBe(true);
    expect(phoneIsMobile('01204419520')).toBe(true);
    expect(phoneIsMobile('01504419520')).toBe(true);
    expect(phoneIsMobile('+201004419520')).toBe(true);
  });

  it('rejects a landline and a number of the wrong length', () => {
    expect(phoneIsMobile('0403333333')).toBe(false);
    expect(phoneIsMobile('0100441952')).toBe(false);
    expect(phoneIsMobile('01304419520')).toBe(false);
  });
});

describe('joinAddress', () => {
  it('says the village once when the clinic already typed it into its address line', () => {
    expect(joinAddress(['شارع الجمهورية، مطوبس', 'مطوبس', 'مركز مطوبس', 'كفر الشيخ'])).toBe('شارع الجمهورية، مطوبس، مركز مطوبس، كفر الشيخ');
  });

  it('drops a repeat the spelling only hides', () => {
    expect(joinAddress(['مطوبس', 'مطوبس، مركز مطوبس'])).toBe('مطوبس، مركز مطوبس');
  });

  it('keeps every part that adds something, and skips empty ones', () => {
    expect(joinAddress(['شارع الجمهورية', null, '', 'مطوبس'])).toBe('شارع الجمهورية، مطوبس');
  });
});
