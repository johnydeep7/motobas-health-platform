import { describe, expect, it } from 'vitest';
import { fitBox, groupPins, pinPanelNote } from '../../app/_lib/map-pins';
import type { MapPlace } from '../../app/_lib/map-pins';

const place = (id: string, nameAr: string, villageNameAr: string, latitude: number, longitude: number): MapPlace => ({
  id,
  nameAr,
  kind: 'CLINIC',
  villageNameAr,
  latitude,
  longitude,
});

describe('groupPins', () => {
  it('makes one pin per village and puts it at the middle of that village places', () => {
    const pins = groupPins([place('a', 'عيادة النور', 'مطوبس', 31.4, 30.8), place('b', 'عيادة الشفا', 'مطوبس', 31.6, 31.0)]);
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

describe('fitBox', () => {
  it('does not let one far-away village zoom the map out over the whole Delta', () => {
    const pins = groupPins([
      place('a', 'أ', 'مطوبس', 31.3, 30.6),
      place('b', 'ب', 'منية المرشد', 31.35, 30.62),
      place('c', 'ج', 'برمبال', 31.32, 30.65),
      place('d', 'د', 'السعادة', 31.34, 30.63),
      place('e', 'ه', 'إبيانة', 31.31, 30.61),
      place('f', 'و', 'برج مغيزل', 31.6, 30.98),
      place('g', 'ز', 'الروس', 31.33, 30.64),
      place('h', 'ح', 'وقف قبلي', 31.36, 30.66),
      place('i', 'ط', 'القن', 31.29, 30.59),
      place('j', 'ي', 'مجاهد', 31.37, 30.67),
    ]);
    const box = fitBox(pins);
    expect(box).not.toBeNull();
    const [[west, south], [east, north]] = box!;
    expect(east).toBeLessThan(30.7);
    expect(north).toBeLessThan(31.4);
    expect(west).toBeGreaterThan(30.5);
    expect(south).toBeGreaterThan(31.2);
  });

  it('takes every pin when there are only a few', () => {
    const box = fitBox(groupPins([place('a', 'أ', 'مطوبس', 31.3, 30.6), place('b', 'ب', 'الروس', 31.6, 30.9)]));
    expect(box).toEqual([
      [30.6, 31.3],
      [30.9, 31.6],
    ]);
  });

  it('says nothing for an empty map', () => {
    expect(fitBox([])).toBeNull();
  });
});

describe('what the pin panel says about the point', () => {
  const pin = (over: Partial<{ count: number; approximateCount: number; approximateBasisAr: string | null }>) => ({
    id: 'v',
    villageNameAr: 'الروس',
    label: 'الروس · ٣',
    count: 3,
    placeName: null,
    latitude: 31.3,
    longitude: 30.6,
    approximateCount: 0,
    approximateBasisAr: null,
    ...over,
  });

  it('says nothing when every place behind the pin sits on its own point', () => {
    expect(pinPanelNote(pin({}) as never)).toBe('');
  });

  it('names the basis when the whole pin is rough', () => {
    expect(pinPanelNote(pin({ approximateCount: 3, approximateBasisAr: 'مركز القرية' }) as never)).toBe(
      'إحداثيات تقريبية: مركز القرية. الدبوس بيوريك المكان على التقريب، مش باب المكان.',
    );
  });

  it('counts the rough ones when the pin holds both', () => {
    expect(pinPanelNote(pin({ approximateCount: 2, approximateBasisAr: 'منتصف الشارع' }) as never)).toBe(
      '٢ من ٣ أماكن هنا إحداثياتها تقريبية (منتصف الشارع).',
    );
  });
});
