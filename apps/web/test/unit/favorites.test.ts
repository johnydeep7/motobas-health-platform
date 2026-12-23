import { beforeEach, describe, expect, it } from 'vitest';
import { isFavorite, readFavorites, removeFavorite, toggleFavorite } from '../../app/_lib/favorites';

const place = (id: string, nameAr = `مكان ${id}`) => ({ id, nameAr, kind: 'CLINIC', specialtyAr: 'أسنان', villageNameAr: 'مطوبس' });

describe('المفضلة على الجهاز', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('saves a place, reads it back, and takes it out again', () => {
    expect(toggleFavorite(place('a'))).toBe(true);
    expect(isFavorite('a')).toBe(true);
    expect(readFavorites().map((p) => p.id)).toEqual(['a']);

    expect(toggleFavorite(place('a'))).toBe(false);
    expect(isFavorite('a')).toBe(false);
    expect(readFavorites()).toEqual([]);
  });

  it('keeps the newest first, so the list reads like the order the visitor saved in', () => {
    toggleFavorite(place('a'));
    toggleFavorite(place('b'));
    toggleFavorite(place('c'));
    expect(readFavorites().map((p) => p.id)).toEqual(['c', 'b', 'a']);
  });

  it('never keeps the same place twice', () => {
    toggleFavorite(place('a'));
    toggleFavorite(place('b'));
    toggleFavorite(place('a'));
    toggleFavorite(place('a'));
    const rows = readFavorites();
    expect(rows.filter((p) => p.id === 'a')).toHaveLength(1);
    expect(rows).toHaveLength(2);
  });

  it('removes by id and ignores a place that was never saved', () => {
    toggleFavorite(place('a'));
    removeFavorite('a');
    removeFavorite('nope');
    expect(readFavorites()).toEqual([]);
  });

  it('survives junk in storage instead of throwing', () => {
    localStorage.setItem('motobas.favorites', 'not json');
    expect(readFavorites()).toEqual([]);
    localStorage.setItem('motobas.favorites', JSON.stringify([{ nope: true }, place('ok')]));
    expect(readFavorites().map((p) => p.id)).toEqual(['ok']);
  });
});
