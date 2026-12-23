import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ContactPage from '../../app/contact/page';
import SiteContactSettingsPanel from '../../app/_components/SiteContactSettingsPanel';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const EMPTY = { publicEmail: null, publicPhone: null, publicWhatsapp: null, extraLines: [] };
afterEach(() => {
  vi.unstubAllGlobals();
});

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
    mockFetch((url) =>
      url.endsWith('/public/site-contact')
        ? {
            body: {
              publicEmail: 'johanydeep779@gmail.com',
              publicPhone: '0101 234 5678',
              publicWhatsapp: '201012345678',
              extraLines: [
                { label: 'تليجرام', value: 'https://t.me/motobas' },
                { label: 'ساعات الرد', value: 'من 9 لـ 5' },
              ],
            },
          }
        : undefined,
    );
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
  const CHANNELS = [
    { id: 'email', type: 'email', label: 'البريد الإلكتروني', value: 'a@b.co', enabled: true },
    { id: 'phone', type: 'phone', label: 'اتصال', value: '01012345678', enabled: true },
  ];

  it('loads the channels he saved, sends them back in one save, and says how many phones get the alert', async () => {
    const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
    const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
      calls.push({ path, method, body });
      if (method === 'PATCH') return { ok: true, status: 200, data: { ...EMPTY, channels: CHANNELS, extraLines: [] } };
      return { ok: true, status: 200, data: { ...EMPTY, channels: CHANNELS, extraLines: [], devices: 0 } };
    });
    render(<SiteContactSettingsPanel call={call} />);
    expect(await screen.findByDisplayValue('a@b.co')).toBeInTheDocument();
    expect(screen.getByText(/مفيش موبايل مسجل للتنبيهات/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('قيمة القناة 1'), { target: { value: 'hello@motobas.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ القنوات' }));
    expect(await screen.findByText(/اتحفظ/)).toBeInTheDocument();
    const save = calls.find((c) => c.method === 'PATCH')!;
    expect(save.path).toBe('/manage/site-contact');
    expect((save.body as { channels: Array<{ value: string }> }).channels[0].value).toBe('hello@motobas.test');
  });

  it('adds a channel, and sends a switched-off one with the switch kept', async () => {
    const call = vi.fn(async (_p: string, method?: string, _b?: unknown) =>
      method === 'PATCH'
        ? { ok: true, status: 200, data: { ...EMPTY, channels: [] } }
        : {
            ok: true,
            status: 200,
            data: {
              ...EMPTY,
              channels: [{ id: 'w', type: 'whatsapp', label: 'واتساب', value: '201012345678', enabled: true }],
              devices: 2,
            },
          },
    );
    render(<SiteContactSettingsPanel call={call} />);
    expect(await screen.findByText(/التنبيهات شغالة على 2 موبايل/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('ظاهرة'));
    fireEvent.click(screen.getByRole('button', { name: '+ قناة جديدة' }));
    expect(screen.getByLabelText('قيمة القناة 2')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('اسم القناة 2'), { target: { value: 'تليجرام' } });
    fireEvent.change(screen.getByLabelText('قيمة القناة 2'), { target: { value: '@motobas' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ القنوات' }));
    const save = call.mock.calls.find((c) => c[1] === 'PATCH')!;
    const sent = (save[2] as { channels: Array<{ label: string; enabled: boolean; type: string }> }).channels;
    expect(sent.map((c) => c.label)).toEqual(['واتساب', 'تليجرام']);
    expect(sent[0].enabled).toBe(false);
    expect(sent[1].type).toBe('whatsapp');
  });

  it('shows the reason the API refused a channel instead of a plain failure', async () => {
    const call = vi.fn(async (_p: string, method?: string, _b?: unknown) =>
      method === 'PATCH'
        ? { ok: false, status: 400, data: { message: 'رقم الواتساب لازم يكون بالكود الدولي، أرقام بس (مثال: 201012345678).' } }
        : {
            ok: true,
            status: 200,
            data: { ...EMPTY, channels: [{ id: 'w', type: 'whatsapp', label: 'واتساب', value: '', enabled: true }], devices: 0 },
          },
    );
    render(<SiteContactSettingsPanel call={call} />);
    await screen.findByLabelText('قيمة القناة 1');
    fireEvent.change(screen.getByLabelText('قيمة القناة 1'), { target: { value: '010' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ القنوات' }));
    expect(await screen.findByText(/رقم الواتساب لازم يكون بالكود الدولي/)).toBeInTheDocument();
  });
});
