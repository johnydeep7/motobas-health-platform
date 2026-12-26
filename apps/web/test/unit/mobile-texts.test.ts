import { describe, expect, it } from 'vitest';
import { mergeTexts } from '../../../../apps/mobile/src/texts-merge';

/**
 * The app reads the owner's words from «النصوص» but must never depend on the answer being there.
 *
 * These four shapes are what the API can hand back: a full answer, a partial one, a stale cache written before a key
 * was renamed, and nothing at all (server down). In every case the screen keeps a sentence and never a raw key.
 */
const shipped = { 'home.title': 'ميعاد', 'place.facts.place': 'مكان', 'book.submit.request': 'أرسل طلب الحجز' };

describe('the app texts', () => {
  it('lets the owner’s sentence win over the shipped one', () => {
    const merged = mergeTexts(shipped, { 'home.title': 'ميعاد مطوبس' });
    expect(merged['home.title']).toBe('ميعاد مطوبس');
    expect(merged['place.facts.place']).toBe('مكان');
  });

  it('keeps the shipped sentence for every key the answer left out', () => {
    const merged = mergeTexts(shipped, { 'home.title': 'ميعاد مطوبس' });
    expect(Object.keys(merged).sort()).toEqual(Object.keys(shipped).sort());
    expect(merged['book.submit.request']).toBe('أرسل طلب الحجز');
  });

  it('ignores a key the app does not know, and a blank one', () => {
    const merged = mergeTexts(shipped, { 'home.title': '   ', 'page.removed.long.ago': 'نص قديم' });
    expect(merged['home.title']).toBe('ميعاد');
    expect(merged).not.toHaveProperty('page.removed.long.ago');
  });

  it('shows the shipped sentences when the server answered nothing at all', () => {
    expect(mergeTexts(shipped, null)).toEqual(shipped);
    expect(mergeTexts(shipped, undefined)).toEqual(shipped);
  });
});
