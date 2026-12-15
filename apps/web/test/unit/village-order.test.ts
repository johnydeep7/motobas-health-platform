import { describe, expect, it } from 'vitest';
import { compareVillages, villageRank } from '../../app/_lib/village-order';

describe('the owner order for villages', () => {
  it('ranks the centre first, then the villages he named, then everything else', () => {
    expect(villageRank('مطوبس')).toBe(0);
    expect(villageRank('منية المرشد')).toBe(1);
    expect(villageRank('برمبال')).toBe(2);
    expect(villageRank('السعادة')).toBe(3);
    expect(villageRank('إبيانة')).toBe(4);
  });

  it('sorts a mixed list into that order and keeps the rest by name', () => {
    const sorted = ['وقف قبلي', 'إبيانة', 'السعادة', 'مطوبس', 'برمبال', 'منية المرشد'].sort(compareVillages);
    expect(sorted).toEqual(['مطوبس', 'منية المرشد', 'برمبال', 'السعادة', 'إبيانة', 'وقف قبلي']);
  });
});
