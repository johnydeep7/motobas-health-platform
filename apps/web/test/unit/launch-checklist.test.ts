import { describe, expect, it } from 'vitest';
import { buildLaunchItems } from '../../app/_components/LaunchChecklist';

const ready = {
  organizationsVerified: 1,
  organizationsPending: 0,
  doctorsPending: 0,
  activeBranches: 1,
  activeServices: 1,
};

describe('buildLaunchItems', () => {
  it('lists the four pre-launch conditions in the order the admin works through them', () => {
    expect(buildLaunchItems(ready).map((i) => i.label)).toEqual([
      'في منشأة موثقة واحدة على الأقل',
      'في فرع مفعّل',
      'في خدمة مفعّلة يقدر المريض يحجزها',
      'مفيش طلبات مراجعة متأخرة',
    ]);
  });

  it('marks every condition met when the platform is ready to open', () => {
    expect(buildLaunchItems(ready).every((i) => i.ok)).toBe(true);
  });

  it('is 1 of 4 with no real clinic yet: only the empty review queue counts', () => {
    const items = buildLaunchItems({
      organizationsVerified: 0,
      organizationsPending: 0,
      doctorsPending: 0,
      activeBranches: 0,
      activeServices: 0,
    });
    expect(items.map((i) => i.ok)).toEqual([false, false, false, true]);
  });

  it('counts pending reviews against the last condition and says how many are waiting', () => {
    const items = buildLaunchItems({ ...ready, organizationsPending: 2, doctorsPending: 1 });
    expect(items[3].ok).toBe(false);
    expect(items[3].hint).toContain('2 منشأة');
    expect(items[3].hint).toContain('1 طبيب');
  });

  it('does not let a verified clinic hide a missing active service', () => {
    const items = buildLaunchItems({ ...ready, activeServices: 0 });
    expect(items.map((i) => i.ok)).toEqual([true, true, false, true]);
  });
});
