import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import HomePage from '../../app/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const service = {
  id: 'sv1', bookingMode: 'DIRECT', nextSlotAt: '2026-12-11T13:00:00.000Z',
  medicalService: { nameAr: 'كشف أسنان', category: 'CONSULTATION' },
  branch: { name: 'الفرع الرئيسي', phone: '01004419520', village: { nameAr: 'مطوبس' }, organization: { name: 'عيادة النور' } },
};

const home = () => mockFetch((url) => (url.includes('/directory/services') ? { body: { items: [service] } } : undefined));

describe('the home page first screen', () => {
  it('asks one question and offers one field to answer it', async () => {
    home();
    render(await HomePage());

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('احجز ميعادك واوصل في دورك');
    expect(screen.getByRole('heading', { level: 2, name: 'نساعدك إزاي؟' })).toBeInTheDocument();
    // One field for the doctor's name, the speciality and the complaint. There used to be three.
    expect(screen.getAllByRole('searchbox')).toHaveLength(1);
    // The complaint box is a line of help under that field, not a second form.
    expect(screen.getByText('مش عارف تختار؟ اكتب اللي حاسس بيه في نفس الخانة، وهنقترح عليك التخصص.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'أسنان' })).toBeInTheDocument();
  });

  it('keeps the brand lines exactly as the owner wrote them', async () => {
    home();
    render(await HomePage());

    // The short line sits above the heading, and the heading itself is his sentence, not ours.
    const short = screen.getByText('وقتك عند الدكتور مهم');
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('احجز ميعادك واوصل في دورك');
    expect(short.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('turns a complaint in the patient own words into the clinics that have a time', async () => {
    home();
    render(await HomePage());
    const field = screen.getByRole('searchbox');

    fireEvent.change(field, { target: { value: 'سناني بتوجعني' } });
    expect(screen.getByRole('status')).toHaveTextContent('قصدك أسنان؟');

    fireEvent.submit(field.closest('form') as HTMLFormElement);

    expect(screen.getByRole('heading', { level: 2, name: 'مواعيد أسنان' })).toBeInTheDocument();
    expect(screen.getByText('عيادة النور')).toBeInTheDocument();
  });

  it('leaves a doctor name to the search page instead of guessing a speciality', async () => {
    home();
    render(await HomePage());
    const field = screen.getByRole('searchbox');

    fireEvent.change(field, { target: { value: 'د منى حسن' } });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    fireEvent.submit(field.closest('form') as HTMLFormElement);

    // Nothing was intercepted: the field keeps its plain GET to the search page.
    expect(field.closest('form')).toHaveAttribute('action', '/search');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('احجز ميعادك واوصل في دورك');
    expect(screen.getByRole('heading', { level: 2, name: 'نساعدك إزاي؟' })).toBeInTheDocument();
  });

  it('picks a speciality from the chips without typing anything', async () => {
    home();
    render(await HomePage());

    fireEvent.click(screen.getByRole('button', { name: 'أسنان' }));
    expect(screen.getByRole('heading', { level: 2, name: 'مواعيد أسنان' })).toBeInTheDocument();
  });
});

describe('the rest of the home page', () => {
  it('keeps the app to one slim strip', async () => {
    home();
    render(await HomePage());

    expect(screen.getByRole('link', { name: 'نزّل تطبيق أندرويد' })).toHaveAttribute('href', expect.stringContaining('/releases/download/'));
    expect(screen.getByText(/تطبيق أندرويد متاح للتنزيل دلوقتي/)).toBeInTheDocument();
    // The second button and the long paragraph that made this a block are gone.
    expect(screen.queryByRole('link', { name: 'ابدأ بالبحث من الموقع' })).not.toBeInTheDocument();
  });

  it('says why in two lines instead of two cards', async () => {
    home();
    render(await HomePage());

    expect(screen.getByRole('heading', { name: 'ليه ميعاد؟' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'بدون حساب' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'من مطوبس لأهل مطوبس' })).not.toBeInTheDocument();
  });

  it('ends on the questions, all of them closed', async () => {
    home();
    const { container } = render(await HomePage());

    const faq = screen.getByRole('heading', { name: 'أسئلة شائعة' }).closest('section') as HTMLElement;
    const sections = container.querySelectorAll('main > section');
    expect(sections[sections.length - 1]).toBe(faq);

    const answers = faq.querySelectorAll('details');
    expect(answers.length).toBeGreaterThan(0);
    answers.forEach((d) => expect(d.hasAttribute('open')).toBe(false));
    expect(within(faq).getByText('هل محتاج أعمل حساب؟')).toBeInTheDocument();
  });
});
