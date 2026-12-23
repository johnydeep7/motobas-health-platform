import { describe, expect, it } from 'vitest';
import { buildIcs, escapeIcsText, foldIcsLine, icsUtc } from '../../app/_lib/ics';

const start = new Date('2026-12-13T07:30:00.000Z');
const end = new Date('2026-12-13T08:00:00.000Z');

const bytes = (s: string) => new TextEncoder().encode(s).length;
/** Undo the folding the way a calendar does: a CRLF followed by a space continues the previous line. */
const unfold = (ics: string) => ics.replace(/\r\n /g, '');

describe('icsUtc', () => {
  it('writes the UTC form every calendar accepts', () => {
    expect(icsUtc(new Date('2026-01-02T03:04:05Z'))).toBe('20260102T030405Z');
    expect(icsUtc(new Date('2026-12-31T23:59:59Z'))).toBe('20261231T235959Z');
  });
});

describe('escapeIcsText', () => {
  it('escapes the four characters that would end a value or a line', () => {
    expect(escapeIcsText('a;b,c\\d')).toBe('a\\;b\\,c\\\\d');
    expect(escapeIcsText('سطر\nجديد')).toBe('سطر\\nجديد');
    expect(escapeIcsText('سطر\r\nجديد')).toBe('سطر\\nجديد');
  });
});

describe('foldIcsLine', () => {
  it('leaves a short line alone', () => {
    expect(foldIcsLine('SUMMARY:حجز')).toBe('SUMMARY:حجز');
  });

  it('folds a long Arabic line without splitting a character', () => {
    const line = `DESCRIPTION:${'ميعاد في عيادة الأسنان '.repeat(8)}`;
    const folded = foldIcsLine(line);
    const parts = folded.split('\r\n ');
    expect(parts.length).toBeGreaterThan(1);
    // Every folded line fits the 75-octet rule once its leading continuation space is counted.
    expect(bytes(parts[0])).toBeLessThanOrEqual(75);
    for (const part of parts.slice(1)) expect(bytes(` ${part}`)).toBeLessThanOrEqual(75);
    // Nothing was lost and no multi-byte character was cut in half.
    expect(parts.join('')).toBe(line);
    expect(folded).not.toContain('\uFFFD');
  });
});

describe('buildIcs', () => {
  const ics = buildIcs(
    {
      uid: 'MB-1234',
      start,
      end,
      summary: 'حجز في عيادة الأسنان, مطوبس',
      description: 'الرمز: MB-1234',
      location: 'شارع الجمهورية؛ مطوبس',
    },
    new Date('2026-12-10T15:00:00Z'),
  );

  it('is a complete calendar with CRLF line endings', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('VERSION:2.0');
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n');
  });

  it('carries the appointment in UTC so it lands at the right hour anywhere', () => {
    expect(ics).toContain('DTSTART:20261213T073000Z');
    expect(ics).toContain('DTEND:20261213T080000Z');
    expect(ics).toContain('DTSTAMP:20261210T150000Z');
  });

  it('gives the same booking the same UID, so adding it twice updates one event', () => {
    const again = buildIcs({ uid: 'MB-1234', start, end, summary: 'حجز' });
    const uid = (text: string) => /UID:([^\r\n]+)/.exec(text)?.[1];
    expect(uid(ics)).toBe(uid(again));
    expect(uid(ics)).toMatch(/^MB-1234@/);
  });

  it('escapes the text values and adds a reminder an hour before', () => {
    expect(ics).toContain('SUMMARY:حجز في عيادة الأسنان\\, مطوبس');
    expect(ics).toContain('LOCATION:شارع الجمهورية؛ مطوبس');
    expect(ics).toContain('TRIGGER:-PT60M');
    expect(ics).toContain('STATUS:CONFIRMED');
  });

  it('leaves out what the booking does not have', () => {
    const bare = buildIcs({ uid: 'MB-2', start, end, summary: 'حجز' });
    expect(bare).not.toContain('DESCRIPTION:الرمز');
    expect(bare).not.toContain('LOCATION:');
  });

  it('unfolds back to one line per property', () => {
    const lines = unfold(ics).split('\r\n').filter(Boolean);
    expect(lines.every((line) => !line.startsWith(' '))).toBe(true);
    expect(lines.filter((line) => line.startsWith('BEGIN:VEVENT'))).toHaveLength(1);
  });
});
