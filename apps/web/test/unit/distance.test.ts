import { describe, expect, it } from 'vitest';
import { distanceMeters, formatDistance, sortByDistance } from '../../app/_lib/distance';

// Two points in Matubis and one a little north of it, so the numbers are the town's own and not a made-up pair.
const here = { latitude: 31.2905, longitude: 30.5172 };
const near = { latitude: 31.2915, longitude: 30.5172 };
const far = { latitude: 31.3205, longitude: 30.5172 };

describe('distanceMeters', () => {
  it('measures a real distance between two points', () => {
    const d = distanceMeters(here, near);
    expect(d).not.toBeNull();
    // A thousandth of a degree of latitude is about 111 metres.
    expect(d as number).toBeGreaterThan(100);
    expect(d as number).toBeLessThan(125);
  });

  it('answers null for a place with no coordinate, and for the 0,0 placeholder', () => {
    expect(distanceMeters(here, { latitude: null, longitude: null })).toBeNull();
    expect(distanceMeters(here, {})).toBeNull();
    expect(distanceMeters(here, { latitude: 0, longitude: 0 })).toBeNull();
  });
});

describe('formatDistance', () => {
  it('reads metres under a kilometre and kilometres above it, in Arabic digits', () => {
    expect(formatDistance(430)).toBe('٤٥٠ متر');
    expect(formatDistance(20)).toBe('٥٠ متر');
    expect(formatDistance(2300)).toBe('٢٫٣ كم');
    expect(formatDistance(12400)).toBe('١٢ كم');
  });

  it('never shows a Latin digit', () => {
    expect(formatDistance(2300)).not.toMatch(/[0-9]/);
  });
});

describe('sortByDistance', () => {
  it('puts the nearest first and leaves a place with no coordinate at the end', () => {
    const places = [
      { id: 'unknown', latitude: null, longitude: null },
      { id: 'far', ...far },
      { id: 'near', ...near },
    ];
    expect(sortByDistance(places, here).map((p) => p.id)).toEqual(['near', 'far', 'unknown']);
  });

  it('keeps the original order when the distances tie, so the list does not jump about', () => {
    const places = [
      { id: 'a', ...near },
      { id: 'b', ...near },
    ];
    expect(sortByDistance(places, here).map((p) => p.id)).toEqual(['a', 'b']);
  });
});
