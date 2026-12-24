import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import HomeFlow, { type FlowService } from '../../app/_components/HomeFlow';

// «نساعدك إزاي؟»: the home page as one path, not a brochure. The test reads what the screen offers at each step, what
// it refuses to offer, and where each button sends the patient, without a service call anywhere.

const soon = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

const service = (over: Partial<FlowService> = {}): FlowService => ({
  id: 's1',
  name: 'كشف أسنان',
  org: 'عيادة النور',
  branch: 'الفرع الرئيسي',
  village: 'مطوبس',
  nextSlotAt: soon(3),
  state: 'BOOKABLE',
  phone: null,
  ...over,
});

const flow = (props: Partial<Parameters<typeof HomeFlow>[0]> = {}) => (
  <HomeFlow services={props.services ?? [service()]} totalServices={props.totalServices ?? 1} todaySlots={props.todaySlots} />
);

describe('«نساعدك إزاي؟» - the home page as one path', () => {
  it('asks one question and offers the ten specialities the day actually fills with', () => {
    render(flow());
    expect(screen.getByRole('heading', { name: 'نساعدك إزاي؟' })).toBeInTheDocument();
    expect(screen.getByText('اختار تخصص، أو اكتب اسم الدكتور أو اللي حاسس بيه.')).toBeInTheDocument();
    const picks = within(screen.getByRole('group', { name: 'تخصصات' })).getAllByRole('button');
    expect(picks.map((b) => b.textContent)).toEqual([
      'أسنان',
      'أطفال',
      'نساء وتوليد',
      'باطنة',
      'عيون',
      'عظام',
      'أنف وأذن',
      'جلدية',
      'تحاليل',
      'أشعة',
    ]);
  });

  it('shows the real times available today with a link straight into booking, and hides the strip when there are none', () => {
    const slots = [
      { slotId: 'sl1', serviceId: 'svc-1', serviceName: 'كشف أسنان', startsAt: soon(2) },
      { slotId: 'sl2', serviceId: 'svc-2', serviceName: 'كشف أطفال', startsAt: soon(4) },
    ];
    const { rerender } = render(flow({ todaySlots: slots }));
    expect(screen.getByRole('heading', { name: 'متاح النهاردة' })).toBeInTheDocument();
    const chips = screen.getAllByRole('link').filter((a) => a.className === 'today-chip');
    expect(chips).toHaveLength(2);
    expect(chips[0]).toHaveAttribute('href', '/book?service=svc-1&mode=DIRECT');
    expect(chips[0].textContent).toContain('كشف أسنان');
    expect(screen.getByText(/مواعيد حقيقية من جدول المكان/)).toBeInTheDocument();

    rerender(flow({ todaySlots: [] }));
    expect(screen.queryByRole('heading', { name: 'متاح النهاردة' })).toBeNull();
  });

  it('reads a complaint as a suggestion, says it is a guess, and takes the patient to that speciality on ابحث', () => {
    render(flow({ services: [service()] }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ضرسي بيوجعني' } });

    const hint = screen.getByRole('status');
    expect(hint.textContent).toContain('قصدك');
    expect(hint.textContent).toContain('أسنان');

    fireEvent.submit(screen.getByRole('search'));
    expect(screen.getByRole('heading', { name: 'مواعيد أسنان' })).toBeInTheDocument();
  });

  it('does not read a doctor name as a complaint, and leaves the field searching for that name', () => {
    render(flow());
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'د حسن' } });
    expect(screen.queryByRole('status')).toBeNull();
    // A name is a search: the form keeps its own GET action and the page is not pulled into the speciality step.
    expect(screen.getByRole('search')).toHaveAttribute('action', '/search');
    fireEvent.submit(screen.getByRole('search'));
    expect(screen.getByRole('heading', { name: 'نساعدك إزاي؟' })).toBeInTheDocument();
  });

  it('takes a tapped speciality to the clinics that have a time, and only the ones that really have one', () => {
    const services = [
      service({ id: 'a', org: 'عيادة النور', name: 'كشف أسنان' }),
      service({ id: 'b', org: 'معمل مطوبس', name: 'تحاليل دم' }),
      service({ id: 'c', org: 'عيادة الأمل', name: 'كشف عيون', state: 'NO_SLOTS' }),
      service({ id: 'd', org: 'مركز الأشعة', name: 'أشعة', state: 'CALL' }),
    ];
    render(flow({ services, totalServices: 4 }));

    fireEvent.click(screen.getByRole('button', { name: 'أسنان' }));
    expect(screen.getByRole('heading', { name: 'مواعيد أسنان' })).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain('عيادة النور');
    expect(rows[0].textContent).toContain('كشف أسنان · مطوبس');
    expect(rows[0].textContent).toContain('أقرب ميعاد');
    // No clinic without a time is offered as if it had one.
    expect(screen.queryByText('عيادة الأمل')).toBeNull();
    expect(screen.queryByText('مركز الأشعة')).toBeNull();
  });

  it('says the speciality has nothing today and shows the nearest clinics that do, instead of a blank list', () => {
    render(flow({ services: [service({ name: 'كشف أسنان', org: 'عيادة النور' })] }));

    fireEvent.click(screen.getByRole('button', { name: 'عيون' }));
    expect(screen.getByText('مفيش عيون متاح للحجز دلوقتي. دي أقرب العيادات المتاحة:')).toBeInTheDocument();
    expect(screen.getByText('عيادة النور')).toBeInTheDocument();
  });

  it('asks for the booking rather than the time when the clinic takes requests', () => {
    const services = [
      service({ id: 'a', org: 'عيادة النور', name: 'كشف أسنان', state: 'REQUEST' }),
      service({ id: 'b', org: 'عيادة الشفاء', name: 'كشف أسنان', nextSlotAt: null }),
    ];
    render(flow({ services, totalServices: 2 }));

    fireEvent.click(screen.getByRole('button', { name: 'أسنان' }));
    const links = screen.getAllByRole('link').filter((a) => a.className === 'btn btn-accent');
    expect(links[0]).toHaveAttribute('href', '/book?service=a&mode=REQUEST');
    expect(links[0].textContent).toBe('اطلب حجز');
    expect(links[1]).toHaveAttribute('href', '/book?service=b');
    expect(links[1].textContent).toBe('اختار الميعاد');
    // A clinic with no time on offer says nothing about a nearest appointment.
    expect(screen.getAllByRole('listitem')[1].textContent).not.toContain('أقرب ميعاد');
  });

  it('counts what is left in the search, and carries the speciality into it', () => {
    render(flow({ services: [service()], totalServices: 9 }));

    fireEvent.click(screen.getByRole('button', { name: 'أسنان' }));
    expect(screen.getByRole('link', { name: 'شوف كل النتايج في البحث' })).toHaveAttribute(
      'href',
      '/search?q=%D8%A3%D8%B3%D9%86%D8%A7%D9%86',
    );
    expect(screen.getByText(/· 9 خدمة متاحة/)).toBeInTheDocument();
  });

  it('goes back to the one question, and forgets the speciality it was showing', () => {
    render(flow());

    fireEvent.click(screen.getByRole('button', { name: 'أسنان' }));
    fireEvent.click(screen.getByRole('button', { name: 'تغيير التخصص' }));
    expect(screen.getByRole('heading', { name: 'نساعدك إزاي؟' })).toBeInTheDocument();

    // With nothing chosen the way back is «رجوع», and the list is «أقرب المواعيد المتاحة».
    fireEvent.click(screen.getByRole('button', { name: 'ابحث' }));
    expect(screen.getByRole('heading', { name: 'نساعدك إزاي؟' })).toBeInTheDocument();
  });
});
