import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import HomePage from '../../app/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const slot = {
  slotId: 's1', startsAt: '2026-12-11T13:00:00.000Z', remaining: 1,
  serviceId: 'sv1', serviceName: 'كشف أسنان', doctor: 'منى حسن', branchId: 'b1', branchName: 'فرع مطوبس',
  organizationName: 'عيادة النور', villageNameAr: 'مطوبس',
};

const home = (items: unknown[]) => mockFetch((url) => (url.includes('/directory/today-slots') ? { body: { items } } : undefined));

describe('the home page', () => {
  it('puts the real times of the day at the top, each one straight into booking', async () => {
    home([slot]);
    render(await HomePage());

    expect(screen.getByRole('heading', { name: 'متاح النهاردة' })).toBeInTheDocument();
    const chip = screen.getByText('كشف أسنان').closest('a');
    expect(chip).toHaveAttribute('href', '/book?service=sv1&mode=DIRECT');
    expect(chip).toHaveTextContent('كشف أسنان');
    // The strip says what happens when a time is gone before the tap, instead of failing later.
    expect(screen.getByText(/لو الميعاد اتاخد قبل ما تدوس/)).toBeInTheDocument();
  });

  it('says nothing at all when the day has no open slots left', async () => {
    home([]);
    render(await HomePage());
    expect(screen.queryByRole('heading', { name: 'متاح النهاردة' })).not.toBeInTheDocument();
  });

  it('links the real Android build instead of promising an app that is coming soon', async () => {
    home([]);
    render(await HomePage());
    const download = screen.getByRole('link', { name: 'نزّل تطبيق أندرويد' });
    expect(download).toHaveAttribute('href', expect.stringContaining('/releases/download/'));
    expect(screen.getByText(/تطبيق أندرويد متاح للتنزيل دلوقتي/)).toBeInTheDocument();
    expect(screen.queryByText(/قريبًا على أندرويد/)).not.toBeInTheDocument();
  });
});
