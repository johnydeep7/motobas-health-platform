import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '@testing-library/react';
import SpecialtyIcon from '../../app/_components/SpecialtyIcon';

/**
 * The marks on the speciality grid.
 *
 * Thirty-seven sections, thirty-seven drawings, one set: the same box, the same stroke weight, the same colour rule. What
 * these tests hold is that the set stays whole. A section the API seeds but this file forgets would draw the fallback
 * cross, and a patient looking for the dentist would see the same picture as the one for the pharmacy.
 *
 * The list of sections is read from the API's own seed rather than copied here, so adding a section there fails this
 * test until it has a mark of its own. A section the owner adds later in the admin panel is a different matter: it
 * cannot be known here, and the fallback covers it.
 */
// Two candidates, so the file is found whether the suite runs from the web workspace or from the repository root.
const seedPath = ['../api/src/common/specialty-groups.ts', 'apps/api/src/common/specialty-groups.ts']
  .map((from) => join(process.cwd(), from))
  .find((path) => existsSync(path));
const seed = readFileSync(seedPath ?? '', 'utf8');
// The pattern tolerates a line break between the fields: this reads the seed's source, and how that source is laid
// out is the formatter's business, not this test's. Prettier splitting one entry over several lines once made this
// find sixteen of thirty-seven sections and fail, which is a fact about the layout rather than about the seed.
const SEEDED = [...seed.matchAll(/\{\s*key: '([a-z-]+)',\s*nameAr:/g)].map((match) => match[1]);

const mark = (key: string) => render(<SpecialtyIcon name={key} />).container.querySelector('svg') as SVGElement;

describe('the speciality marks', () => {
  it('finds the sections in the API seed, so the rest of this file is testing something', () => {
    expect(SEEDED.length).toBeGreaterThan(30);
    expect(SEEDED).toContain('dental');
    expect(SEEDED).toContain('cardio');
  });

  it('draws a mark of its own for every section the directory seeds', () => {
    const fallback = mark('a-section-nobody-drew').innerHTML;
    const drawn: string[] = [];
    for (const key of SEEDED) {
      const svg = mark(key);
      expect(svg, key).toHaveAttribute('data-specialty-icon', key);
      expect(svg.innerHTML.trim().length, `${key} draws nothing`).toBeGreaterThan(10);
      expect(svg.innerHTML, `${key} falls back to the generic cross`).not.toBe(fallback);
      drawn.push(svg.innerHTML);
    }
    // No two sections share a drawing: a copy-paste that forgot to change the picture is the failure this catches.
    expect(new Set(drawn).size).toBe(SEEDED.length);
  });

  it('draws the generic medical mark for a section it has not drawn yet, rather than nothing', () => {
    const added = mark('owner-added-section');
    expect(added.innerHTML.trim().length).toBeGreaterThan(10);
    expect(added.innerHTML).toBe(mark('another-owner-added-section').innerHTML);
  });

  it('holds one stroke weight, one box and no fill, so thirty-seven drawings read as one set', () => {
    for (const key of [...SEEDED, 'owner-added-section']) {
      const svg = mark(key);
      expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
      expect(svg).toHaveAttribute('fill', 'none');
      expect(svg).toHaveAttribute('stroke', 'currentColor');
      expect(svg).toHaveAttribute('stroke-width', '1.6');
      expect(svg).toHaveAttribute('stroke-linecap', 'round');
      expect(svg).toHaveAttribute('stroke-linejoin', 'round');
    }
  });

  it('is decoration: the tile beside it already says the section in words', () => {
    const svg = mark('dental');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
  });
});
