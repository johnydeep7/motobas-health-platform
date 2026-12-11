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
  it('offers the next real appointment of the day, linked to its booking form', async () => {
    home([slot]);
    render(await HomePage());

    expect(screen.getByRole('heading', { name: 'أقرب ميعاد النهاردة' })).toBeInTheDocument();
    expect(screen.getByText('كشف أسنان · د. منى حسن')).toBeInTheDocument();
    expect(screen.getByText('عيادة النور · فرع مطوبس · مطوبس')).toBeInTheDocument();
    expect(screen.getByText('كشف أسنان · د. منى حسن').closest('a')).toHaveAttribute('href', '/book?service=sv1&mode=DIRECT');
  });

  it('says nothing at all when the day has no open slots left', async () => {
    home([]);
    render(await HomePage());
    expect(screen.queryByRole('heading', { name: 'أقرب ميعاد النهاردة' })).not.toBeInTheDocument();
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
