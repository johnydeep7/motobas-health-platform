import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ContactPage from '../../app/contact/page';
import SiteContactSettingsPanel from '../../app/_components/SiteContactSettingsPanel';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const EMPTY = { publicEmail: null, publicPhone: null, publicWhatsapp: null, extraLines: [] };
afterEach(() => { vi.unstubAllGlobals(); });

describe('the contact page reads his details from the panel', () => {
  it('shows only the email when that is all he has set', async () => {
    mockFetch((url) => (url.endsWith('/public/site-contact') ? { body: { ...EMPTY, publicEmail: 'johanydeep779@gmail.com' } } : undefined));
    render(await ContactPage());
    expect(screen.getAllByRole('link', { name: 'johanydeep779@gmail.com' })[0]).toHaveAttribute('href', 'mailto:johanydeep779@gmail.com');
    expect(screen.queryByRole('heading', { name: 'التليفون' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'واتساب' })).toBeNull();
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
    expect(document.querySelector('a[href*="wa.me"]')).toBeNull();
  });

  it('adds the phone, the WhatsApp link and his own lines the moment he saves them', async () => {
    mockFetch((url) => (url.endsWith('/public/site-contact') ? { body: {
      publicEmail: 'johanydeep779@gmail.com', publicPhone: '0101 234 5678', publicWhatsapp: '201012345678',
      extraLines: [{ label: 'تليجرام', value: 'https://t.me/motobas' }, { label: 'ساعات الرد', value: 'من 9 لـ 5' }],
    } } : undefined));
    render(await ContactPage());
    expect(screen.getAllByRole('link', { name: '0101 234 5678' })[0]).toHaveAttribute('href', 'tel:01012345678');
    expect(screen.getAllByRole('link', { name: 'افتح واتساب' })[0]).toHaveAttribute('href', 'https://wa.me/201012345678');
    expect(screen.getAllByRole('link', { name: 'تليجرام' })[0]).toHaveAttribute('href', 'https://t.me/motobas');
    expect(screen.getByText('من 9 لـ 5')).toBeInTheDocument();
    expect(document.querySelector('footer a[href="tel:01012345678"]')).toBeTruthy();
  });

  it('renders no email line at all when he clears it, and invents nothing in its place', async () => {
    mockFetch((url) => (url.endsWith('/public/site-contact') ? { body: EMPTY } : undefined));
    render(await ContactPage());
    expect(document.querySelector('a[href^="mailto:"]')?.getAttribute('href') ?? '').not.toContain('johanydeep779');
    expect(screen.queryByRole('heading', { name: 'البريد الإلكتروني' })).toBeNull();
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
  });

  it('keeps the old address when the API cannot answer, so the page is never left with no way to reach him', async () => {
    mockFetch(() => ({ status: 503, body: {} }));
    render(await ContactPage());
    expect(screen.getAllByRole('link', { name: 'johanydeep779@gmail.com' })[0]).toHaveAttribute('href', 'mailto:johanydeep779@gmail.com');
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
  });
});

describe('the settings tab in the panel', () => {
  it('loads what is saved, sends one save, and says how many phones get the alert', async () => {
    const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
    const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
      calls.push({ path, method, body });
      if (method === 'PATCH') return { ok: true, status: 200, data: { ...EMPTY, publicEmail: 'a@b.co', publicPhone: '01012345678' } };
      return { ok: true, status: 200, data: { ...EMPTY, publicEmail: 'a@b.co', devices: 0 } };
    });
    render(<SiteContactSettingsPanel call={call} />);
    expect(await screen.findByDisplayValue('a@b.co')).toBeInTheDocument();
    expect(screen.getByText(/مفيش موبايل مسجل للتنبيهات/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('رقم التليفون'), { target: { value: '01012345678' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ البيانات' }));
    expect(await screen.findByText(/اتحفظ/)).toBeInTheDocument();
    const save = calls.find((c) => c.method === 'PATCH')!;
    expect(save.path).toBe('/manage/site-contact');
    expect(save.body).toMatchObject({ publicEmail: 'a@b.co', publicPhone: '01012345678', publicWhatsapp: '' });
  });

  it('shows that alerts are on when a phone is registered, and a plain error when the save is refused', async () => {
    const call = vi.fn(async (_p: string, method?: string) => (method === 'PATCH'
      ? { ok: false, status: 400, data: {} }
      : { ok: true, status: 200, data: { ...EMPTY, devices: 2 } }));
    render(<SiteContactSettingsPanel call={call} />);
    expect(await screen.findByText(/التنبيهات شغالة على 2 موبايل/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'احفظ البيانات' }));
    expect(await screen.findByText(/فيه خانة مش مظبوطة/)).toBeInTheDocument();
  });
});
