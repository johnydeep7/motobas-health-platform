import { describe, expect, it } from 'vitest';
import { ratingFigure, stars } from '../../app/_lib/ratings';

describe('ratingFigure', () => {
  it('writes the average in Western digits, so a five is never read as a zero', () => {
    expect(ratingFigure(5)).toBe('5');
    expect(ratingFigure(4)).toBe('4');
    expect(ratingFigure(0)).toBe('0');
  });

  it('keeps one decimal, so 4.5 does not become 5', () => {
    expect(ratingFigure(4.5)).toBe('4.5');
    expect(ratingFigure(4.34)).toBe('4.3');
  });

  it('has nothing to say when there is no average yet', () => {
    expect(ratingFigure(null)).toBe('—');
  });
});

describe('stars', () => {
  it('fills to the rating and hollows the rest', () => {
    expect(stars(5)).toBe('★★★★★');
    expect(stars(0)).toBe('☆☆☆☆☆');
    expect(stars(9)).toBe('★★★★★');
  });
});
