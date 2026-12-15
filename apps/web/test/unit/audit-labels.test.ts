import { describe, expect, it } from 'vitest';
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
  it('names the thing in the owner\'s words, whichever spelling the row uses', () => {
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
