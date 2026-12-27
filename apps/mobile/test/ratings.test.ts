import { describe, expect, it } from 'vitest';
import { ratingWords } from '../src/ratings';

/** A rating is a figure that stands alone, so it is written the way a figure is written on this product. */
describe('ratingWords', () => {
  it('writes a five in Western digits, so it cannot come out looking like a zero', () => {
    expect(ratingWords(5)).toBe('5');
    expect(ratingWords(4)).toBe('4');
    expect(ratingWords(0)).toBe('0');
  });

  it('keeps one decimal, so 4.5 does not become 5', () => {
    expect(ratingWords(4.5)).toBe('4.5');
    expect(ratingWords(4.34)).toBe('4.3');
  });

  it('has nothing to say when there is no average yet', () => {
    expect(ratingWords(null)).toBe('—');
  });
});
