import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HomeChallenge } from '../../app/_components/HomeSections';
import type { HomepageChallenge } from '../../app/_lib/homepage';

/**
 * «تحدي الشهر»: one figure the platform counted, drawn against the goal the owner set.
 *
 * The API owns the counting and the floor: it sends a challenge only when there is something true to draw, and null
 * otherwise. The page's whole job is to draw what it is given, in Arabic-Indic digits, and to disappear when given
 * nothing.
 */
const challenge = (overrides: Partial<HomepageChallenge> = {}): HomepageChallenge => ({
  metric: 'PLACES',
  unitAr: 'مكان في الدليل',
  value: 159,
  target: 200,
  remaining: 41,
  percent: 80,
  reached: false,
  titleAr: 'الدليل بيكبر',
  sublineAr: 'وصلنا {value} من {target} {unit}، وفاضل {remaining}.',
  buttonAr: 'ابحث عن مكان',
  href: '/search',
  ...overrides,
});

describe('the month challenge on the home page', () => {
  it('draws the counted figure against the goal, in Arabic digits, on a real progress bar', () => {
    const { container } = render(<HomeChallenge challenge={challenge()} />);

    expect(screen.getByRole('heading', { name: 'الدليل بيكبر' })).toBeInTheDocument();
    expect(screen.getByText('١٥٩ من ٢٠٠ مكان في الدليل')).toBeInTheDocument();
    expect(screen.getByText('وصلنا ١٥٩ من ٢٠٠ مكان في الدليل، وفاضل ٤١.')).toBeInTheDocument();

    const bar = container.querySelector('progress') as HTMLProgressElement | null;
    expect(bar).not.toBeNull();
    expect(bar?.value).toBe(159);
    expect(bar?.max).toBe(200);

    expect(screen.getByRole('link', { name: 'ابحث عن مكان' })).toHaveAttribute('href', '/search');
  });

  it('says the goal was reached instead of reporting a bar past its end', () => {
    const { container } = render(
      <HomeChallenge challenge={challenge({ value: 240, remaining: 0, percent: 100, reached: true, sublineAr: '' })} />,
    );

    expect(screen.getByText('تم الهدف')).toBeInTheDocument();
    // A bar past its own end is a bar nobody can read: the drawn value stops at the goal.
    expect((container.querySelector('progress') as HTMLProgressElement | null)?.value).toBe(200);
  });

  it('stays away while the count is too small to mean anything', () => {
    // Ten of the eleven confirmed bookings were test data: a public «11 of 100» reads as a broken site, so the
    // section waits for a real count instead of drawing a number nobody should see yet.
    const { container } = render(
      <HomeChallenge challenge={challenge({ metric: 'BOOKINGS_MONTH', value: 11, target: 100, remaining: 89, percent: 11 })} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('draws nothing at all when the API has nothing true to show', () => {
    const { container } = render(<HomeChallenge challenge={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('leaves out the button when the owner cleared its words or its address', () => {
    render(<HomeChallenge challenge={challenge({ buttonAr: null })} />);
    expect(screen.queryByRole('link')).toBeNull();
  });
});
