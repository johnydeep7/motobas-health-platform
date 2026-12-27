import { describe, expect, it } from 'vitest';
import { ratingWords, stars } from '../../app/_lib/ratings';

describe('ratingWords', () => {
  it('says a five star average in a word, so it cannot come out looking like a zero', () => {
    expect(ratingWords(5)).toBe('خمسة');
    expect(ratingWords(1)).toBe('واحد');
    expect(ratingWords(3)).toBe('ثلاثة');
  });

  it('says a half the way people say it', () => {
    expect(ratingWords(4.5)).toBe('أربعة ونصف');
    expect(ratingWords(2.5)).toBe('اثنان ونصف');
  });

  it('falls back to digits for an average that is neither whole nor half', () => {
    expect(ratingWords(4.3)).toBe('٤.٣');
    expect(ratingWords(4.8)).toBe('٤.٨');
  });

  it('has nothing to say when there is no average yet', () => {
    expect(ratingWords(null)).toBe('—');
  });
});

describe('stars', () => {
  it('fills to the rating and hollows the rest', () => {
    expect(stars(5)).toBe('★★★★★');
    expect(stars(0)).toBe('☆☆☆☆☆');
    expect(stars(9)).toBe('★★★★★');
  });
});
