import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { auditActionAr, auditEntityAr, auditFieldAr } from '../../app/admin/manage/audit-labels';

describe('auditActionAr', () => {
  it('reads an action the owner sees often as a sentence', () => {
    expect(auditActionAr('ORGANIZATION_CREATED')).toBe('إنشاء منشأة');
    expect(auditActionAr('ORGANIZATION_STATUS_SUSPENDED')).toBe('إيقاف منشأة');
    expect(auditActionAr('BOOKING_CANCELLED')).toBe('إلغاء حجز');
    expect(auditActionAr('DIRECTORY_LISTING_VERIFIED')).toBe('توثيق مكان');
  });

  it('builds an action it has never seen from its verb and its thing, so a new one still reads', () => {
    // Neither of these is in the written list; both are the shapes the API writes.
    expect(auditActionAr('ANNOUNCEMENT_CREATED')).toBe('إضافة إعلان');
    expect(auditActionAr('SPECIALTY_DEACTIVATED')).toBe('إيقاف تخصص');
  });

  it('falls back to the code rather than inventing words for something it cannot read', () => {
    expect(auditActionAr('SOMETHING_ENTIRELY_NEW')).toBe('SOMETHING_ENTIRELY_NEW');
  });
});

describe('auditEntityAr', () => {
  it("names the thing in the owner's words, whichever spelling the row uses", () => {
    expect(auditEntityAr('Organization')).toBe('منشأة');
    expect(auditEntityAr('BOOKING')).toBe('حجز');
    expect(auditEntityAr('DirectoryListing')).toBe('مكان في الدليل');
  });

  it('shows a table name it does not know instead of hiding it', () => {
    expect(auditEntityAr('MysteryTable')).toBe('MysteryTable');
  });
});

describe('auditFieldAr', () => {
  it('translates the keys that appear in most rows and leaves the rest as they are', () => {
    expect(auditFieldAr('changes')).toBe('اللي اتغير');
    expect(auditFieldAr('previousStatus')).toBe('الحالة قبل');
    expect(auditFieldAr('someNewKey')).toBe('someNewKey');
  });
});

/**
 * The log is read by the owner, in Arabic. A code the API writes and the label map does not know reaches him in
 * English, which is how «تعديل ReportSettings» and «VISIT_NOTE_SAVED» got into the panel. This reads the API's own
 * source for every action and table name it can write and fails when one of them would print as a code.
 */
describe('every code the API writes has Arabic words', () => {
  const read = (dir: string): string =>
    readdirSync(dir, { withFileTypes: true })
      .flatMap((e) => {
        const full = join(dir, e.name);
        if (e.isDirectory()) return read(full);
        return e.name.endsWith('.ts') ? [readFileSync(full, 'utf8')] : [];
      })
      .join('\n');
  const source = read(join(__dirname, '../../../api/src'));
  const codes = (re: RegExp) => [...new Set([...source.matchAll(re)].map((m) => m[1]))];

  it('reads the API source it is checking', () => {
    expect(source.length).toBeGreaterThan(10_000);
  });

  it('finds the codes it is meant to check', () => {
    expect(codes(/action: '([A-Z][A-Z0-9_]{3,})'/g).length).toBeGreaterThan(50);
    expect(codes(/entityType: '([A-Za-z][A-Za-z0-9]+)'/g).length).toBeGreaterThan(20);
  });

  it('never prints an action as a raw code', () => {
    const unread = codes(/action: '([A-Z][A-Z0-9_]{3,})'/g).filter((a) => auditActionAr(a) === a);
    expect(unread).toEqual([]);
  });

  it('never prints a table name as a raw code', () => {
    const unread = codes(/entityType: '([A-Za-z][A-Za-z0-9]+)'/g).filter((e) => auditEntityAr(e) === e);
    expect(unread).toEqual([]);
  });
});
