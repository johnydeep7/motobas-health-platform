import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import PlanCard from '../../app/_components/PlanCard';

/**
 * «كارت المرحلة»: the card a clinic reads on the signup page. Its name, up to four real features, its price, and one
 * button — and no percentage anywhere, because the share of a whole was how the packages were explained to the owner,
 * not a number any clinic was meant to read.
 */
const STAGE = {
  key: 'SUBSCRIBER',
  nameAr: 'مشترك ميعاد',
  priceText: '200 جنيه في الشهر',
  items: [
    { key: 'FACILITY_CARD_PHOTO', nameAr: 'صورة أو لوجو المنشأة على بطاقتها' },
    { key: 'HOURLY_REPORTS', nameAr: 'تقرير الحجوزات بالساعة' },
    { key: 'VISIT_LOG', nameAr: 'سجل الزيارات وملاحظة الدكتور' },
    { key: 'FACILITY_REVIEW', nameAr: 'مراجعة تعديلات المنشأة قبل النشر' },
  ],
};

describe('«كارت المرحلة»', () => {
  it('draws the stage name, its features and its price', () => {
    render(<PlanCard stage={STAGE} />);
    expect(screen.getByRole('heading', { name: 'مشترك ميعاد' })).toBeInTheDocument();
    expect(screen.getByText('200 جنيه في الشهر')).toBeInTheDocument();
    for (const item of STAGE.items) expect(screen.getByText(item.nameAr)).toBeInTheDocument();
  });

  it('carries one button and no percentage', () => {
    render(<PlanCard stage={STAGE} />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent('ابدأ التسجيل');
    expect(links[0]).toHaveAttribute('href', '#signup');
    expect(document.body.textContent).not.toMatch(/%|٪/);
  });

  it('says «غير محدد» when nobody has priced the stage', () => {
    render(<PlanCard stage={{ ...STAGE, key: 'YOURS', nameAr: 'ميعادك ميعاد', priceText: 'غير محدد' }} />);
    expect(screen.getByText('غير محدد')).toBeInTheDocument();
  });

  // «إظهار الأسعار على الموقع» is off today, so the signup page must not print a price the owner has not published.
  // One switch decides it for the whole card, and the card says when the price is decided instead.
  it('prints no price at all while prices are switched off, and says when it is decided', () => {
    render(<PlanCard stage={STAGE} showPrice={false} />);
    expect(screen.queryByText('200 جنيه في الشهر')).toBeNull();
    expect(screen.getByText('السعر بيتحدد بعد التجربة')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'مشترك ميعاد' })).toBeInTheDocument();
    for (const item of STAGE.items) expect(screen.getByText(item.nameAr)).toBeInTheDocument();
  });

  it('prints the price the moment the switch is on', () => {
    render(<PlanCard stage={STAGE} showPrice />);
    expect(screen.getByText('200 جنيه في الشهر')).toBeInTheDocument();
    expect(screen.queryByText('السعر بيتحدد بعد التجربة')).toBeNull();
  });

  it('draws a stage with no features without an empty list', () => {
    const { container } = render(<PlanCard stage={{ ...STAGE, items: [] }} />);
    expect(container.querySelector('.plan-card-items')).toBeNull();
    expect(screen.getByRole('heading', { name: 'مشترك ميعاد' })).toBeInTheDocument();
  });
});
