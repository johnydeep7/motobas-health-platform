import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import HomePage from '../../app/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

/**
 * «اعرف دورك»: the card asks for a booking number and a follow-up code, and a patient who had just booked did not know
 * what either field wanted. The card now says where the two come from, what the number looks like, and why the number
 * alone is not enough. The words are copy, so this test pins the copy: a later edit that drops the explanation fails.
 */
const payload = {
  settings: {
    headlineAr: 'من البيت للعيادة على ميعاد',
    sublineAr: 'وقتك محفوظ ودورك معروف',
    searchPlaceholderAr: 'أسنان، معمل تحاليل، صيدلية',
    quickChips: [],
    sections: [{ key: 'widget', enabled: true, limit: 1 }],
    trustLineAr: 'الأرقام محسوبة من بيانات الدليل.',
    rankingNoteAr: 'المواضع المدفوعة تُعلَّم بكلمة «إعلان» أو «مميز».',
  },
  stats: { places: 0, villages: 0, phones: 0, publishedHours: 0, bookableClinics: 0, bookingsThisMonth: null, minBookings: 5, tiles: [] },
  specialities: [],
  openNow: { mode: 'NONE', publishedHours: 0, items: [] },
  slots: { mode: 'NONE', horizonHours: 72, today: false, items: [] },
  offers: [],
  faqs: [],
};

const payloadWith = (section: Record<string, unknown>) => ({ ...payload, settings: { ...payload.settings, sections: [section] } });

const home = () => mockFetch((url) => (url.includes('/public/homepage') ? { body: payload } : undefined));

describe('the «اعرف دورك» card', () => {
  it('says where the booking number and the code come from, and what the number looks like', async () => {
    home();
    render(await HomePage());

    const hint = screen.getByText(/صفحة تأكيد الحجز/);
    expect(hint).toHaveTextContent('صفحة تأكيد الحجز');
    expect(hint).toHaveTextContent('MTB-');
    // The code is what proves the booking is the patient's own; the number alone opens nothing.
    expect(hint).toHaveTextContent('رمز الإدارة');
    // One name for the code across the whole site: the receipt, the card and the FAQ all say «رمز الإدارة».
    expect(hint).not.toHaveTextContent('رمز المتابعة');
    expect(hint).toHaveTextContent('فلا يكفي الرقم وحده');
  });

  it('shows the line the owner wrote in the panel instead of the approved one', async () => {
    mockFetch((url) =>
      url.includes('/public/homepage')
        ? { body: payloadWith({ key: 'widget', enabled: true, limit: 1, hintAr: 'سطر كتبه صاحب الموقع بنفسه.' }) }
        : undefined,
    );
    render(await HomePage());

    expect(screen.getByText('سطر كتبه صاحب الموقع بنفسه.')).toBeInTheDocument();
    expect(screen.queryByText(/الرقم والرمز تجدهما في صفحة تأكيد الحجز/)).not.toBeInTheDocument();
  });

  it('shows the shape of the booking number in the first field and names the code in the second', async () => {
    home();
    render(await HomePage());

    expect(screen.getByLabelText('رقم الحجز')).toHaveAttribute('placeholder', 'MTB-XXXXXXXXXX');
    expect(screen.getByLabelText('رمز الإدارة')).toHaveAttribute('placeholder', 'الرمز من صفحة التأكيد');
  });
});
