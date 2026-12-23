import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import FavoriteButton from '../../app/_components/FavoriteButton';
import FavoritesList from '../../app/_components/FavoritesList';
import { readFavorites, toggleFavorite } from '../../app/_lib/favorites';

const place = { id: 'p1', nameAr: 'عيادة أمان', kind: 'CLINIC', specialtyAr: 'أسنان', villageNameAr: 'مطوبس' };

describe('زرار المفضلة', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts unsaved, saves on the first tap and removes on the second', () => {
    render(<FavoriteButton place={place} />);
    const button = screen.getByRole('button');
    expect(button.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(button);
    expect(readFavorites().map((p) => p.id)).toEqual(['p1']);
    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button'));
    expect(readFavorites()).toEqual([]);
    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('false');
  });

  it('shows a place that was already saved as saved when the card is drawn', () => {
    toggleFavorite(place);
    render(<FavoriteButton place={place} />);
    expect(screen.getByRole('button').getAttribute('aria-pressed')).toBe('true');
  });
});

describe('صفحة المفضلة', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('says there is nothing saved yet, and how to save something', () => {
    render(<FavoritesList />);
    expect(screen.getByText('مفيش أماكن في المفضلة لسه')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'افتح دليل الأماكن' })).toBeTruthy();
  });

  it('draws a saved place with its page link, and removes it when asked', () => {
    toggleFavorite(place);
    render(<FavoritesList />);
    expect(screen.getByRole('link', { name: 'عيادة أمان' }).getAttribute('href')).toBe('/directory/place/p1');
    fireEvent.click(screen.getByRole('button', { name: 'شيلها من المفضلة' }));
    expect(readFavorites()).toEqual([]);
    expect(screen.getByText('مفيش أماكن في المفضلة لسه')).toBeTruthy();
  });
});
