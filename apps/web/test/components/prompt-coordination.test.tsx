import { afterEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import Announcements from '../../app/_components/Announcements';
import { setInstallOfferVisible } from '../../app/_lib/prompts';
import { mockFetch } from '../helpers/fetch';

const bar = {
  id: 'ann-1',
  text: 'التطبيق متاح دلوقتي — ثبّته على شاشتك الرئيسية',
  style: 'BAR',
  trigger: 'PAGE_LOAD',
  dismissible: true,
  button: null,
};

afterEach(() => {
  setInstallOfferVisible(false);
  localStorage.clear();
  sessionStorage.clear();
});

describe('two install prompts never stack', () => {
  it('the bar steps aside while the install sheet is on screen, and comes back after it', async () => {
    mockFetch((url) => (url.includes('/announcements') ? { body: [bar] } : undefined));
    render(<Announcements />);
    expect(await screen.findByText(bar.text)).toBeInTheDocument();

    // The sheet appears (a phone that has already booked gets it): the owner's bar waits.
    act(() => setInstallOfferVisible(true));
    expect(screen.queryByText(bar.text)).not.toBeInTheDocument();

    // The sheet is closed or dismissed: the bar is back.
    act(() => setInstallOfferVisible(false));
    expect(await screen.findByText(bar.text)).toBeInTheDocument();
  });
});
