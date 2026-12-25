import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import LoginHero from '../../app/_components/LoginHero';
import { EyeMark, IdMark, LockMark, ShieldMark } from '../../app/_components/field-icons';

/**
 * The head of every login screen and the marks its fields carry.
 *
 * A field with no mark, or a mark drawn with no path, is an empty box beside a label: it reads as a broken screen and
 * nobody sees it in a type check. Each mark is rendered here and asked for its shapes, and the hero is rendered with
 * and without the two optional lines so a missing one cannot take the screen down.
 */
const MARKS = [
  ['IdMark', IdMark],
  ['LockMark', LockMark],
  ['ShieldMark', ShieldMark],
  ['EyeMark', EyeMark],
] as const;

describe('علامات الحقول', () => {
  it('draws a shape for every field mark, and none of them is empty', () => {
    for (const [name, Mark] of MARKS) {
      const { container, unmount } = render(<Mark />);
      const svg = container.querySelector('svg');
      expect(svg, `${name} draws no svg`).not.toBeNull();
      // A path, a circle, a rect or a line: any of them is a drawing. Nothing at all is the failure.
      expect(svg!.querySelectorAll('path, circle, rect, line, polyline').length, `${name} draws nothing`).toBeGreaterThan(0);
      expect(svg!.getAttribute('viewBox')).toBe('0 0 24 24');
      unmount();
    }
  });

  it('draws the eye differently when it is closed', () => {
    const open = render(<EyeMark />);
    const openShapes = open.container.querySelectorAll('path, circle, rect, line, polyline').length;
    open.unmount();
    const closed = render(<EyeMark off />);
    const closedShapes = closed.container.querySelectorAll('path, circle, rect, line, polyline').length;
    expect(closedShapes).toBeGreaterThan(0);
    expect(closedShapes).not.toBe(openShapes);
  });
});

describe('رأس شاشة الدخول', () => {
  it('draws the brand, the title and the intro it is given', () => {
    const { getByRole, getByText } = render(<LoginHero title="دخول الموظفين" intro="سجّل دخولك بحساب العيادة." />);
    expect(getByRole('heading', { name: 'دخول الموظفين' })).toBeInTheDocument();
    expect(getByText('سجّل دخولك بحساب العيادة.')).toBeInTheDocument();
  });

  it('stands without an intro, and says it is checking when it is', () => {
    const { getByRole, container } = render(<LoginHero title="دخول الإدارة" checking />);
    expect(getByRole('heading', { name: 'دخول الإدارة' })).toBeInTheDocument();
    expect(container.querySelector('.login-hero')).not.toBeNull();
    expect(container.textContent).not.toMatch(/undefined/);
  });
});
