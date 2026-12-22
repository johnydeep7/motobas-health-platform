import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { BrandMark } from '../../app/_components/BrandLockup';

/**
 * The mark's colours belong to the site, not to the file.
 *
 * On 22 December 2026 changing the accent left one occurrence of the old #F2A93B in the home page: the plus in the
 * brand mark was painted with the literal colour, so the owner's pick reached everything except his own logo. It now
 * reads the same variables the appearance panel writes.
 */
describe('the brand mark', () => {
  it('takes the brand colour and the accent from the site variables', () => {
    const { container } = render(<BrandMark />);
    const svg = container.querySelector('svg')!;
    const plate = svg.querySelector('rect')!;
    expect(plate.getAttribute('fill')).toBe('var(--brand, #0F6B66)');
    const plus = [...svg.querySelectorAll('path')].find((p) => p.getAttribute('d') === 'M20 21v7M16.5 24.5h7')!;
    expect(plus.getAttribute('stroke')).toBe('var(--accent, #F2A93B)');
  });

  it('keeps the light tone readable on a dark hero', () => {
    const { container } = render(<BrandMark tone="light" />);
    const svg = container.querySelector('svg')!;
    expect(svg.querySelector('rect')!.getAttribute('fill')).toBe('#FFFFFF');
    const calendar = [...svg.querySelectorAll('rect')][1]!;
    expect(calendar.getAttribute('stroke')).toBe('var(--brand, #0F6B66)');
  });
});
