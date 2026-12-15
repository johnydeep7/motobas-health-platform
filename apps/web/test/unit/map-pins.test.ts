import { describe, expect, it } from 'vitest';
import { groupPins } from '../../app/_lib/map-pins';
import type { MapPlace } from '../../app/_lib/map-pins';

const place = (id: string, nameAr: string, villageNameAr: string, latitude: number, longitude: number): MapPlace => ({ id, nameAr, kind: 'CLINIC', villageNameAr, latitude, longitude });

describe('groupPins', () => {
  it('makes one pin per village and puts it at the middle of that village places', () => {
    const pins = groupPins([
      place('a', 'عيادة النور', 'مطوبس', 31.4, 30.8),
      place('b', 'عيادة الشفا', 'مطوبس', 31.6, 31.0),
    ]);
    expect(pins).toHaveLength(1);
    expect(pins[0].villageNameAr).toBe('مطوبس');
    expect(pins[0].latitude).toBeCloseTo(31.5);
    expect(pins[0].longitude).toBeCloseTo(30.9);
    expect(pins[0].count).toBe(2);
  });

  it('reads the same way on every pin, and keeps the lone place name for the tooltip', () => {
    const pins = groupPins([place('a', 'عيادة النور', 'مطوبس', 31.4, 30.8)]);
    expect(pins[0].label).toBe('مطوبس · ١');
    expect(pins[0].placeName).toBe('عيادة النور');
    expect(pins[0].count).toBe(1);
  });

  it('prints the count in Arabic-Indic digits beside the village name', () => {
    const pins = groupPins([
      place('a', 'عيادة النور', 'مطوبس', 31.4, 30.8),
      place('b', 'عيادة الشفا', 'مطوبس', 31.5, 30.9),
      place('c', 'عيادة الرحمة', 'مطوبس', 31.6, 31.0),
    ]);
    expect(pins[0].label).toBe('مطوبس · ٣');
  });

  it('keeps villages apart and puts the busiest first', () => {
    const pins = groupPins([
      place('a', 'عيادة النور', 'السعادة', 31.4, 30.8),
      place('b', 'عيادة الشفا', 'مطوبس', 31.5, 30.9),
      place('c', 'عيادة الرحمة', 'مطوبس', 31.6, 31.0),
    ]);
    expect(pins.map((p) => p.villageNameAr)).toEqual(['مطوبس', 'السعادة']);
  });

  it('ignores a place with no village name rather than pinning it nowhere', () => {
    expect(groupPins([place('a', 'عيادة النور', '  ', 31.4, 30.8)])).toHaveLength(0);
  });

  it('puts the centre first and the villages he named next, whatever their counts', () => {
    const pins = groupPins([
      place('a', 'عيادة النور', 'إبيانة', 31.4, 30.8),
      place('b', 'عيادة الشفا', 'السعادة', 31.5, 30.9),
      place('c', 'عيادة الرحمة', 'برمبال', 31.6, 31.0),
      place('d', 'عيادة الأمل', 'منية المرشد', 31.7, 31.1),
      place('e', 'عيادة السلام', 'مطوبس', 31.8, 31.2),
    ]);
    expect(pins.map((p) => p.villageNameAr)).toEqual(['مطوبس', 'منية المرشد', 'برمبال', 'السعادة', 'إبيانة']);
  });
});
