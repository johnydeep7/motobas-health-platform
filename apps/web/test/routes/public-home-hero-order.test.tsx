import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import HomePage from '../../app/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

/**
 * The four lines at the top of the home page, in the order he asked for on 20 December 2026.
 *
 * The slogan comes first and biggest, because it is the one thing a visitor should read; then the promise it makes;
 * then the greeting; then the directory line as the smallest of the four. Before this, the greeting and the directory
 * line sat above the slogan because they came from the app's home screen, which buried the slogan in the middle of the
 * block and made four lines read as four lines of equal weight.
 */
const payload = (settings: Record<string, unknown> = {}) => ({
  settings: {
    headlineAr: 'من البيت للعيادة على ميعاد',
    sublineAr: 'وقتك محفوظ ودورك معروف',
    greetingAr: 'كن حامدا فقد سمع الله لمن حمده',
    kickerAr: 'دليل مطوبس الطبي',
    searchPlaceholderAr: 'أسنان، معمل تحاليل، صيدلية',
    quickChips: [],
    sections: [],
    trustLineAr: '',
    rankingNoteAr: '',
    ...settings,
  },
});

const home = (settings: Record<string, unknown> = {}) => {
  mockFetch((url) => (url.includes('/public/homepage') ? { body: payload(settings) } : undefined));
};

/** The lines as drawn, top to bottom, read off the rendered block rather than out of the settings object. */
const drawnLines = (container: HTMLElement) => Array.from(container.querySelectorAll('.home-hero .hero-line'))
  .map((line) => line.textContent?.trim());

describe('the home page hero: the order of the four lines', () => {
  it('opens with the slogan, then the promise, then the greeting, then the directory line', async () => {
    home();
    const { container } = render(await HomePage());

    expect(drawnLines(container)).toEqual([
      'من البيت للعيادة على ميعاد',
      'وقتك محفوظ ودورك معروف',
      'كن حامدا فقد سمع الله لمن حمده',
      'دليل مطوبس الطبي',
    ]);
  });

  it('draws the slogan as the one heading and as the first thing in the block', async () => {
    home();
    const { container } = render(await HomePage());

    const hero = container.querySelector('.home-hero');
    expect(hero?.firstElementChild?.tagName).toBe('H1');
    expect(hero?.firstElementChild).toHaveTextContent('من البيت للعيادة على ميعاد');
    // The other three are lines of text, not headings competing with it.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('keeps the search field, its note and the quick words under the four lines, where they were', async () => {
    home();
    const { container } = render(await HomePage());

    const hero = container.querySelector('.home-hero') as HTMLElement;
    const kicker = hero.querySelector('.home-kicker') as HTMLElement;
    const search = hero.querySelector('form.search') as HTMLElement;
    const note = hero.querySelector('.note') as HTMLElement;

    // DOCUMENT_POSITION_FOLLOWING: the field and the note come after the last of the four lines.
    expect(kicker.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(search.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('مطوبس وقُراها')).toBeInTheDocument();
  });

  it('draws his own words when he changes the directory line in the panel', async () => {
    home({ kickerAr: 'دليل مطوبس الطبي والقرى' });
    const { container } = render(await HomePage());

    expect(drawnLines(container)[3]).toBe('دليل مطوبس الطبي والقرى');
  });

  it('leaves the greeting out when he clears it, and keeps the slogan first', async () => {
    home({ greetingAr: '' });
    const { container } = render(await HomePage());

    expect(drawnLines(container)).toEqual([
      'من البيت للعيادة على ميعاد',
      'وقتك محفوظ ودورك معروف',
      'دليل مطوبس الطبي',
    ]);
    expect(container.querySelector('.home-hero')?.firstElementChild?.tagName).toBe('H1');
  });
});
